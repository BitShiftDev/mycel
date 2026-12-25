import {
  DEFAULT_PROFILE_ID,
  PROFILE_TEMPLATES,
  t,
  useProfile,
  type ProfileTemplateId,
} from '@mycel/i18n';
import { computed, DOCUMENT, EnvironmentInjector, inject, Service, signal } from '@angular/core';
import {
  DisposableGroup,
  IconRegistry,
  showNotice,
  Workbench,
  Workspace,
  type WorkspaceSnapshot,
} from '@mycel/api-v2';
import {
  describeError,
  IpcVaultAdapter,
  LayoutParseError,
  MetadataCache,
  type CloseReport,
  type RecentVault,
  type VaultAdapter,
  type VaultInfo,
  type VaultOpenMode,
  Vault,
  VaultConfig,
  VaultSearch,
  WorkspaceLayout,
} from '@mycel/core';
import { mycelIconEntries } from '@mycel/icons';
import { conflictNotices } from './conflict-notices';
import { CORE_PLUGINS } from './core-plugin';
import { METADATA_PARSER } from './metadata-parser';
import { PacedUpdates } from './paced-updates';
import { saveOpenViews } from './save-open-views';
import { SEARCH_BACKEND } from './search-backend';
import { VAULT_BRIDGE, type VaultBridge } from './vault-bridge';
import {
  PROFILE_STORAGE_KEY,
  saveVaultProfile,
  storedProfile,
  vaultProfile,
} from './vault-profile';

/** Container der App-Shell, in die Plugins Ribbon- und Statusleisten-Einträge hängen. */
export interface ShellElements {
  readonly ribbonEl: HTMLElement;
  readonly statusBarEl: HTMLElement;
}

/** Eigener Ordner für Layout und Einstellungen, getrennt von `.obsidian/` (Bauplan 7). */
export const LAYOUT_FILE = '.mycel/workspace.json';
const SAVE_DELAY_MS = 1000;

interface OpenVault {
  readonly info: VaultInfo;
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  readonly search: VaultSearch | null;
  readonly workbench: Workbench;
  readonly workspace: Workspace;
  readonly disposables: DisposableGroup;
}

function serializeLayout(workspace: Workspace): string {
  return JSON.stringify(workspace.serialize(), null, 2);
}

function messageOf(error: unknown): string {
  return describeError(error);
}

/**
 * Der geöffnete Vault als Angular-Zustand: dünne Hülle um Vault-Modell, Workbench und Workspace
 * aus den Kern-Bibliotheken, die deren Ereignisse als Signals bereitstellt (Bauplan 4.1, Regel 2).
 * Lädt beim Öffnen die internen Plugins und das gespeicherte Layout und speichert es bei jeder
 * Änderung verzögert zurück.
 */
@Service()
export class VaultSession {
  private readonly bridge = inject(VAULT_BRIDGE);
  private readonly corePlugins = inject(CORE_PLUGINS);
  private readonly injector = inject(EnvironmentInjector);
  private readonly document = inject(DOCUMENT);
  private readonly metadataParser = inject(METADATA_PARSER, { optional: true });
  private readonly searchBackend = inject(SEARCH_BACKEND, { optional: true });

  private readonly current = signal<OpenVault | null>(null);
  readonly info = computed(() => this.current()?.info ?? null);
  readonly vault = computed(() => this.current()?.vault ?? null);
  readonly metadataCache = computed(() => this.current()?.metadataCache ?? null);
  /** Volltextsuche; `null`, wenn die App keine bereitstellt (SEARCH_BACKEND). */
  readonly search = computed(() => this.current()?.search ?? null);
  readonly workspace = computed(() => this.current()?.workspace ?? null);
  readonly workbench = computed(() => this.current()?.workbench ?? null);
  /** Layout für die Shell; neu bei jeder Änderung von Struktur, Titeln oder aktivem Tab. */
  readonly layout = signal<WorkspaceSnapshot | null>(null);
  /**
   * Pfad der Notiz, die zuletzt in einem Tab aktiv war. Bleibt stehen, wenn ein Tab ohne Datei
   * (der Graph) aktiv wird; dann braucht dieser Tab noch einen Bezug (Bauplan 9.1, Befund 7).
   */
  readonly lastActiveFile = signal<string | null>(null);
  /** Zählt Änderungen an der Dateistruktur (anlegen, löschen, umbenennen). */
  readonly treeVersion = signal(0);
  /**
   * Zählt Änderungen im Index: Metadaten einer Notiz oder aufgelöste Links; viele auf einmal
   * zusammengefasst ({@link PacedUpdates}).
   */
  readonly metadataVersion = signal(0);
  /**
   * Zählt Wechsel des aktiven Editors und Änderungen an seinem Text (`workbench.activeEditor`;
   * Gliederung, Fußnoten, Wortzähler).
   */
  readonly editorVersion = signal(0);
  /** Zählt Cursorbewegungen im aktiven Editor, die den Text nicht ändern. */
  readonly selectionVersion = signal(0);
  readonly error = signal<string | null>(null);
  readonly opening = signal(false);
  /**
   * Ordner des Vaults, der gerade aufgeht; `null`, solange nichts aufgeht oder der Nutzer den
   * Ordner im Dialog noch wählt. Die Startseite zeigt daran, welche Karte „Wird geöffnet …“ trägt
   * (Bauplan 9.1, Punkt 8).
   */
  readonly openingPath = signal<string | null>(null);
  /** Solange der erste Durchlauf des Index läuft; der Vault ist währenddessen schon nutzbar. */
  readonly indexing = signal(false);
  /** Ob Vaults geöffnet werden können; nur in Electron. */
  readonly canOpen = this.bridge !== null;
  /** Die zuletzt geöffneten Vaults, neueste zuerst; für die Startseite. */
  readonly recent = signal<readonly RecentVault[]>([]);

  /** Was auf der Startseite gewählt wurde; `null` ohne Wahl. */
  readonly deviceProfile = signal(storedProfile(this.document.defaultView?.localStorage));

  /** Container des offenen Vaults, für {@link reopen}. */
  private shell: ShellElements | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSaved = '';

  constructor() {
    // Beim Schließen des Fensters erst sichern, dann beenden (Bauplan 9.1, Punkt 8).
    this.bridge?.onCloseRequest(() => this.saveForQuit());
  }

  /** Öffnet einen Vault; ohne Pfad wählt der Nutzer den Ordner. Ein offener Vault wird ersetzt. */
  async open(shell: ShellElements, path?: string): Promise<void> {
    await this.openVault(shell, path, 'open');
  }

  /** Wie {@link open}, aber der Dialog erklärt, dass sich ein neuer Ordner anlegen lässt. */
  async create(shell: ShellElements): Promise<void> {
    await this.openVault(shell, undefined, 'create');
  }

  /** Merkt sich das Profil für neue Vaults und solche ohne eigenes. */
  chooseProfile(profile: ProfileTemplateId): void {
    this.deviceProfile.set(profile);
    this.document.defaultView?.localStorage.setItem(PROFILE_STORAGE_KEY, profile);
  }

  /** Lädt den offenen Vault neu, damit überall die Begriffe eines anderen Profils stehen. */
  async reopen(): Promise<void> {
    const root = this.info()?.root;
    if (this.shell && root !== undefined) await this.openVault(this.shell, root, 'open', true);
  }

  private async openVault(
    shell: ShellElements,
    path: string | undefined,
    mode: VaultOpenMode,
    /** Auch dann, wenn der Vault schon offen ist. */
    again = false,
  ): Promise<void> {
    const bridge = this.bridge;
    if (!bridge) {
      this.error.set(t('app.vaultsDesktopOnly'));
      return;
    }
    if (this.opening()) return;
    this.opening.set(true);
    this.error.set(null);
    try {
      const target = path ?? (await bridge.choose(mode));
      if (target === null || (target === this.info()?.root && !again)) return;
      this.openingPath.set(target);
      await this.switchTo(bridge, target, shell, mode === 'create');
    } catch (error) {
      this.error.set(t('app.vaultOpenFailed', { reason: messageOf(error) }));
    } finally {
      this.opening.set(false);
      this.openingPath.set(null);
      // Nach jedem Versuch neu lesen: Ein Ordner, der eben noch da war, kann inzwischen fehlen.
      await this.refreshRecent();
    }
  }

  /**
   * Ersetzt den offenen Vault. Der alte wird zuerst vollständig gesichert und geschlossen: Nach
   * `bridge.open` gehört der Dateizugriff im Main-Prozess dem neuen Vault, und ein Editor, der
   * dann erst speichert, schriebe seinen Text in den falschen Ordner. Lässt sich der neue nicht
   * öffnen, kommt der alte zurück.
   */
  private async switchTo(
    bridge: VaultBridge,
    path: string,
    shell: ShellElements,
    created = false,
  ): Promise<void> {
    const previous = this.info();
    await this.flushSave();
    // Layout nicht gespeichert: im alten Vault bleiben, die Meldung steht im Banner.
    if (this.error()) return;
    const unsaved = await this.saveEditors();
    if (unsaved) {
      this.error.set(t('session.vaultStaysOpen', { problem: unsaved }));
      return;
    }
    await this.disposeCurrent();
    let next: OpenVault;
    try {
      next = await this.load(bridge, await bridge.open(path), shell, created);
    } catch (error) {
      if (previous) {
        await this.show(await this.load(bridge, await bridge.open(previous.root), shell));
      }
      throw error;
    }
    await this.show(next);
  }

  private async show(open: OpenVault): Promise<void> {
    this.current.set(open);
    this.startIndexing(open.metadataCache);
    this.updateLayout();
    for (const plugin of this.corePlugins) await plugin.onLayoutReady?.(open.workspace);
    await open.workspace.whenIdle();
  }

  /**
   * Öffnet beim Start den zuletzt benutzten Vault, dessen Ordner noch da ist. Fehlt der jüngste,
   * geht der nächste auf, statt am fehlenden zu scheitern; fehlen alle, bleibt die Startseite, und
   * jede Karte sagt selbst „Ordner nicht gefunden“ (ein Banner dazu wäre dieselbe Meldung noch
   * einmal). Ein Eintrag ohne `exists` (die Prüfung kam nicht rechtzeitig) gilt als vorhanden
   * (Bauplan 9.1, Punkt 8).
   */
  async openLast(shell: ShellElements): Promise<void> {
    await this.refreshRecent();
    const last = this.recent().find((vault) => vault.exists !== false);
    if (last) await this.open(shell, last.path);
  }

  /**
   * Nimmt einen Vault aus der Liste der zuletzt geöffneten, etwa weil sein Ordner fehlt. Das
   * geschieht sofort; ein Hinweis bietet „Rückgängig“ an, statt vorher zu fragen (Bauplan 9.1,
   * Punkt 8). Der Ordner selbst bleibt unberührt.
   */
  async forgetRecent(path: string): Promise<void> {
    const entry = this.recent().find((vault) => vault.path === path);
    try {
      await this.bridge?.forgetRecent(path);
    } finally {
      await this.refreshRecent();
    }
    if (entry) this.offerRestore(entry);
  }

  /** Setzt einen entfernten Eintrag mit seinem alten Platz wieder in die Liste. */
  async restoreRecent(entry: RecentVault): Promise<void> {
    try {
      await this.bridge?.restoreRecent?.(entry);
    } finally {
      await this.refreshRecent();
    }
  }

  private offerRestore(entry: RecentVault): void {
    if (!this.bridge?.restoreRecent) return;
    showNotice(this.document, t('welcome.forgotten', { name: entry.name }), {
      duration: 12_000,
      action: {
        label: t('app.undo'),
        run: () =>
          void this.restoreRecent(entry).catch((error: unknown) =>
            this.error.set(t('welcome.restoreFailed', { reason: messageOf(error) })),
          ),
      },
    });
  }

  /**
   * Liest die Liste samt `exists` neu. Die Startseite ruft es, wenn das Fenster den Fokus
   * bekommt, denn ein Ordner kann zwischendurch verschwinden oder wieder auftauchen (Laufwerk
   * eingehängt); ein Dauerabruf wäre dafür zu viel.
   */
  async refreshRecent(): Promise<void> {
    try {
      this.recent.set((await this.bridge?.recent()) ?? []);
    } catch (error) {
      console.error('Liste der zuletzt geöffneten Vaults nicht lesbar:', error);
    }
  }

  /**
   * Sichert für das Beenden der App: Layout zuerst (mit allen offenen Tabs), dann jeder Editor,
   * dann schließt das Entladen den Vault. Scheitert eins davon, bleibt der Vault offen, und der
   * Main-Prozess fragt, ob der Nutzer zurück ins Fenster will (Bauplan 9.1, Punkt 8).
   */
  private async saveForQuit(): Promise<CloseReport> {
    this.error.set(null);
    try {
      await this.flushSave();
      const failure = this.error() ?? (await this.saveEditors());
      if (failure) return { error: failure };
      await this.notifyQuit();
      await this.disposeCurrent();
      return {};
    } catch (error) {
      return { error: messageOf(error) };
    }
  }

  private async saveEditors(): Promise<string | null> {
    const workspace = this.current()?.workspace;
    return workspace ? saveOpenViews(workspace) : null;
  }

  /** Speichert das Layout und schließt den Vault. */
  async close(): Promise<void> {
    await this.flushSave();
    await this.disposeCurrent();
  }

  private async load(
    bridge: VaultBridge,
    info: VaultInfo,
    shell: ShellElements,
    created = false,
  ): Promise<OpenVault> {
    this.shell = shell;
    const adapter = new IpcVaultAdapter(bridge.invoke);
    const vault = new Vault(adapter, {
      name: info.name,
      ...(info.device === undefined ? {} : { device: info.device }),
    });
    const disposables = new DisposableGroup();
    // Das Banner zeigt nur die Meldung; die Konsole behält den Stacktrace für Fehlerberichte und
    // den Smoke-Test (Bauplan 10, Schritt 2; Bauplan 11).
    /** Text der letzten Meldung, die ein Tab beim Öffnen ausgelöst hat. */
    let viewFailure: string | null = null;
    const report = (error: unknown) => {
      console.error(error);
      this.error.set(messageOf(error));
    };

    disposables.add(bridge.onChanged((changes) => void vault.applyChanges(changes).catch(report)));
    disposables.add(
      vault.on((event) => {
        if (event.type !== 'modify') this.treeVersion.update((version) => version + 1);
      }),
    );
    await vault.load();
    if (!this.metadataParser) {
      throw new Error(t('internalErrors.parserMissing'));
    }
    const metadataCache = new MetadataCache(vault, { parser: this.metadataParser });
    disposables.add(() => metadataCache.dispose());
    const indexChanges = new PacedUpdates(() =>
      this.metadataVersion.update((version) => version + 1),
    );
    disposables.add(() => indexChanges.dispose());
    disposables.add(
      metadataCache.on((event) => {
        // `resolved` folgt auf eine Reihe von Änderungen, die schon gemeldet sind.
        if (event.type !== 'resolved') indexChanges.request();
      }),
    );
    // Vor dem ersten Durchlauf des Index anlegen, sonst fehlen der Suche die ersten Notizen.
    const search = this.searchBackend
      ? new VaultSearch(vault, metadataCache, this.searchBackend)
      : null;
    if (search) disposables.add(() => search.dispose());

    // Eigenes Icon-Set unter Lucide-kompatiblen Namen (Bauplan 8.1, Ablauf Schritt 5).
    const icons = new IconRegistry(mycelIconEntries());
    const config = new VaultConfig(adapter);
    await config.load();
    // Ein neuer Vault beginnt mit der neuen Oberfläche. Auch beim Anlegen lässt sich ein Ordner
    // wählen, der schon ein Vault ist; der behält sein Aussehen.
    if (
      created &&
      !(await adapter.stat(config.configDir)) &&
      !(await adapter.stat(config.ownDir))
    ) {
      await config.updateAppearance({ design: 'mycel' }).catch(report);
      const chosen = this.deviceProfile();
      if (chosen) await saveVaultProfile(config, chosen).catch(report);
    }
    // Vor Workbench und Plugins: Sie holen ihre Texte beim Laden.
    const profile = vaultProfile(config) ?? this.deviceProfile() ?? DEFAULT_PROFILE_ID;
    await useProfile(PROFILE_TEMPLATES[profile]);
    const workbench = new Workbench({
      document: this.document,
      vault: adapter,
      icons,
      config,
      ...shell,
    });
    // Theme und Snippets vor dem ersten Rendern, damit nichts im falschen Farbschema aufblitzt.
    await workbench.appearance.start();
    disposables.add(() => workbench.appearance.dispose());
    // Das Vault-Modell übergeht `.obsidian/`; Theme, Snippets und Konfiguration hören hier mit.
    disposables.add(
      bridge.onChanged((changes) => void workbench.appearance.handleChanges(changes).catch(report)),
    );
    // Tastenkürzel der Befehle und die Bereiche offener Dialoge (Bauplan 5, P2).
    disposables.add(workbench.keymap.attach(this.document));
    disposables.add(workbench.tooltips.attach(this.document));
    disposables.add(workbench.imageZoom.attach(this.document));
    const context = {
      info,
      workbench,
      vault,
      metadataCache,
      search,
      injector: this.injector,
      disposables,
      created,
    };
    for (const plugin of this.corePlugins) plugin.load(context);

    const layout = await this.loadLayout(adapter);
    const openInSystem = bridge.openInSystem?.bind(bridge);
    const workspace = new Workspace({
      document: this.document,
      layout,
      views: workbench.views,
      icons: workbench.icons,
      // Formate ohne Ansicht öffnet das System (Bauplan 1, Grundsatz 5), Fehler kommen als Text.
      ...(openInSystem ? { openInSystem } : {}),
      onError: (error) => {
        report(error);
        viewFailure = this.error();
      },
    });
    disposables.add(
      workspace.on((event) => {
        // Öffnet danach ein Tab fehlerfrei, ist die Meldung zum fehlgeschlagenen Öffnen überholt
        // und verschwindet von selbst; andere Fehler (etwa beim Speichern) bleiben stehen.
        if (event.type === 'view-change' && viewFailure !== null) {
          if (this.error() === viewFailure) this.error.set(null);
          viewFailure = null;
        }
        if (event.type === 'active-leaf-change') return;
        this.updateLayout();
        this.scheduleSave();
      }),
    );
    disposables.add(conflictNotices(vault, workspace, this.document, report));
    disposables.add(workbench.activeEditor.connect(workspace));
    disposables.add(
      workbench.activeEditor.on((event) => {
        if (event.type === 'selection') this.selectionVersion.update((version) => version + 1);
        else this.editorVersion.update((version) => version + 1);
      }),
    );
    this.lastSaved = serializeLayout(workspace);
    return { info, vault, metadataCache, search, workbench, workspace, disposables };
  }

  /**
   * Startet den Index im Hintergrund, statt darauf zu warten: Der Vault soll sofort nutzbar sein
   * (Performance-Budget, Bauplan 10, Schritt 5); Views füllen sich bei `resolved` nach.
   */
  private startIndexing(metadataCache: MetadataCache): void {
    this.indexing.set(true);
    void metadataCache.initialize().finally(() => {
      if (this.current()?.metadataCache === metadataCache) this.indexing.set(false);
    });
  }

  /** Gespeichertes Layout oder ein neues, wenn es fehlt oder kaputt ist. */
  private async loadLayout(adapter: VaultAdapter): Promise<WorkspaceLayout> {
    const stat = await adapter.stat(LAYOUT_FILE);
    if (stat?.type !== 'file') return WorkspaceLayout.create();
    try {
      return WorkspaceLayout.fromJSON(JSON.parse(await adapter.read(LAYOUT_FILE)));
    } catch (error) {
      if (!(error instanceof LayoutParseError || error instanceof SyntaxError)) throw error;
      console.warn(`${LAYOUT_FILE} wird ignoriert:`, error.message);
      return WorkspaceLayout.create();
    }
  }

  private updateLayout(): void {
    const snapshot = this.current()?.workspace.snapshot() ?? null;
    this.layout.set(snapshot);
    if (snapshot?.activeFile) this.lastActiveFile.set(snapshot.activeFile);
  }

  private scheduleSave(): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.flushSave(), SAVE_DELAY_MS);
  }

  private async flushSave(): Promise<void> {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const open = this.current();
    if (!open) return;
    const json = serializeLayout(open.workspace);
    if (json === this.lastSaved) return;
    try {
      await open.vault.adapter.write(LAYOUT_FILE, json);
      this.lastSaved = json;
    } catch (error) {
      this.error.set(t('session.layoutNotSaved', { reason: messageOf(error) }));
    }
  }

  /** Sagt den internen Plugins, dass die App gleich endet; Fehler halten das Beenden nicht auf. */
  private async notifyQuit(): Promise<void> {
    if (!this.current()) return;
    for (const plugin of this.corePlugins) {
      try {
        await plugin.onQuit?.();
      } catch (error) {
        console.error(`Internes Plugin "${plugin.id}" scheiterte vor dem Beenden:`, error);
      }
    }
  }

  private async disposeCurrent(): Promise<void> {
    const open = this.current();
    if (!open) return;
    this.current.set(null);
    this.layout.set(null);
    this.lastActiveFile.set(null);
    this.indexing.set(false);
    for (const plugin of [...this.corePlugins].reverse()) {
      try {
        await plugin.onClose?.();
      } catch (error) {
        console.error(`Internes Plugin "${plugin.id}" ließ sich nicht sauber schließen:`, error);
      }
    }
    await open.workspace.dispose();
    open.disposables.dispose();
  }

  private requireOpen(): OpenVault {
    const open = this.current();
    if (!open) throw new Error(t('files.noVault'));
    return open;
  }
}
