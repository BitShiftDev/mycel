import { t } from '@mycel/i18n';
import {
  confirmDialog,
  createMascot,
  describeError,
  showNotice,
  type Disposable,
  type SettingTabContribution,
  type Workbench,
} from '@mycel/api-v2';
import { createChild } from '../dom/create-element';
import type { ButtonComponent, TextComponent } from '../ui/components';
import { Setting } from '../ui/setting';
import type { CommunityPluginInfo, CommunityPlugins } from './community-plugins';
import { confirmPluginInstall } from './install-prompt';
import { CAPABILITY_LABELS } from './plugin-analysis';
import type { PreparedInstall } from './plugin-install';

/** Wie lange Hinweise zu Installation und Updates stehen bleiben, in Millisekunden. */
const NOTICE_MS = 8_000;

export const COMMUNITY_PLUGINS_TAB_ID = 'community-plugins';

/**
 * Tab „Community-Plugins“ im Einstellungsdialog: eingeschränkter Modus, Installation aus einem
 * Release auf GitHub, installierte Plugins zum Ein- und Ausschalten, Aktualisieren und
 * Deinstallieren, Ladefortschritt, Ladefehler und fehlende Schnittstellen (Bauplan 6.4,
 * Bauplan 9.2 Zeile 4, Bauplan 11).
 *
 * Reines DOM mit {@link Setting}, damit Themes ihn wie die Tabs der Plugins darstellen. Solange er
 * sichtbar ist, zeichnet er Modus und Liste bei jeder Änderung der Verwaltung neu; das Feld zum
 * Installieren bleibt stehen, damit Eingabe und Fokus nicht verloren gehen, wenn nebenher ein
 * Plugin fertig lädt.
 */
export class CommunityPluginsTab implements SettingTabContribution {
  readonly id = COMMUNITY_PLUGINS_TAB_ID;
  readonly name = t('settings.tabCommunityPlugins');
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private readonly modeEl: HTMLElement;
  private readonly installEl: HTMLElement;
  private readonly listEl: HTMLElement;
  private subscription: Disposable | null = null;
  /** IDs, deren Update gerade geprüft oder geschrieben wird. */
  private readonly busy = new Set<string>();

  /**
   * @param confirmTrust fragt vor dem Ausschalten des eingeschränkten Modus nach; Mycel nutzt
   *   dafür {@link confirmCommunityPlugins}.
   */
  constructor(
    private readonly workbench: Workbench,
    private readonly plugins: CommunityPlugins,
    private readonly confirmTrust: () => Promise<boolean>,
  ) {
    this.containerEl = workbench.document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-community-plugins';
    this.modeEl = workbench.document.createElement('div');
    this.installEl = workbench.document.createElement('div');
    this.listEl = workbench.document.createElement('div');
  }

  display(): void {
    this.subscription ??= this.plugins.onChange(() => this.render());
    this.containerEl.replaceChildren(this.modeEl, this.installEl, this.listEl);
    this.renderInstall();
    this.render();
    // Neu einlesen, damit Plugins erscheinen, die seit dem Öffnen des Vaults installiert wurden.
    void this.plugins.refresh().catch((error: unknown) => console.error(error));
  }

  hide(): void {
    this.subscription?.dispose();
    this.subscription = null;
    this.containerEl.replaceChildren();
    this.installEl.replaceChildren();
  }

  private render(): void {
    const { modeEl, listEl, plugins } = this;
    modeEl.replaceChildren();
    listEl.replaceChildren();

    new Setting(modeEl)
      .setName('Eingeschränkter Modus')
      .setDesc(
        'Ist er an, lädt Mycel keine Community-Plugins. Plugins laufen sonst mit vollem Zugriff auf Dateien, Netzwerk und andere Programme.',
      )
      .addToggle((toggle) =>
        toggle
          .setValue(plugins.restricted)
          .setTooltip('Eingeschränkter Modus')
          .onChange(async (restricted) => {
            if (!restricted && !(await this.confirmTrust())) {
              toggle.setValue(true);
              return;
            }
            await plugins.setRestricted(restricted);
          }),
      );

    const installed = plugins.plugins();
    const heading = new Setting(listEl)
      .setName('Installierte Plugins')
      .setDesc(
        installed.length === 0
          ? 'Im Ordner .obsidian/plugins liegen keine Plugins.'
          : `${installed.length} im Ordner .obsidian/plugins`,
      )
      .setHeading();
    if (plugins.canInstall && installed.some((plugin) => plugin.source !== null)) {
      heading.addButton((button) =>
        button
          .setButtonText(plugins.checkingUpdates ? 'Sucht …' : 'Nach Updates suchen')
          .setDisabled(plugins.checkingUpdates)
          .onClick(() => void plugins.checkForUpdates()),
      );
    }
    heading.addExtraButton((button) =>
      button
        .setIcon('refresh-cw')
        .setTooltip('Neu einlesen')
        .onClick(() => void plugins.refresh()),
    );

    for (const plugin of installed) this.renderPlugin(plugin);

    const missing = plugins.missingSymbols();
    if (missing.length > 0) {
      new Setting(listEl)
        .setName('Fehlende Schnittstellen')
        .setDesc(
          `Plugins haben diese Teile der Plugin-API abgefragt, die Mycel noch nicht kennt: ${missing.join(', ')}`,
        )
        .setClass('mycel-missing-symbols');
    }
  }

  /** Eingabe für `owner/repo` oder die Adresse des Repos, mit Fehlerzeile darunter. */
  private renderInstall(): void {
    this.installEl.replaceChildren();
    if (!this.plugins.canInstall) return;
    let text: TextComponent | null = null;
    let button: ButtonComponent | null = null;
    const setting = new Setting(this.installEl)
      .setName('Plugin von GitHub installieren')
      .setDesc(
        'Aus dem neuesten Release eines Repos: owner/repo oder die Adresse auf github.com. Vor dem Installieren zeigt Mycel, was du bekommst.',
      )
      .setClass('mycel-plugin-install');
    const run = async () => {
      if (!text || !button) return;
      const input = text.getValue().trim();
      if (input === '') {
        setting.setErrorMessage('Gib zuerst ein Repository an, etwa owner/repo.');
        text.inputEl.focus();
        return;
      }
      setting.setErrorMessage(null);
      button.setDisabled(true).setButtonText('Lädt …');
      try {
        const installed = await this.runInstall(
          () => this.plugins.prepareInstall(input),
          (message) => setting.setErrorMessage(message),
        );
        if (installed) text.setValue('');
      } finally {
        button.setDisabled(false).setButtonText('Installieren …');
      }
    };
    setting
      .addText((component) => {
        text = component;
        component.setPlaceholder('owner/repo');
        component.inputEl.setAttribute('aria-label', 'Repository auf GitHub');
        component.inputEl.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' || event.isComposing) return;
          event.preventDefault();
          void run();
        });
      })
      .addButton((component) => {
        button = component;
        component
          .setButtonText('Installieren …')
          .setCta()
          .onClick(() => void run());
      });
  }

  /**
   * Prüft einen Release, fragt nach und schreibt das Plugin. Im eingeschränkten Modus fragt Mycel
   * danach wie beim ersten Öffnen eines Vaults, ob Plugins laden dürfen.
   * @returns ob installiert wurde
   */
  private async runInstall(
    prepare: () => Promise<PreparedInstall>,
    report: (message: string) => void,
  ): Promise<boolean> {
    const prepared = await prepare();
    if (!prepared.ok) {
      report(prepared.message);
      return false;
    }
    const { plan } = prepared;
    const answer = await confirmPluginInstall(this.workbench, plan, {
      restricted: this.plugins.restricted,
    });
    if (!answer.install) return false;
    try {
      await this.plugins.install(plan, { enable: answer.enable });
    } catch (error) {
      console.error(error);
      report(`„${plan.manifest.name}“ ließ sich nicht schreiben: ${describeError(error)}`);
      return false;
    }
    const updated = plan.existing !== null;
    showNotice(
      this.workbench.document,
      `„${plan.manifest.name}“ ${plan.manifest.version} ist ${updated ? 'aktualisiert' : 'installiert'}.`,
      // Etwas ist geschafft: Myko freut sich (`docs/maskottchen/README.md`).
      { duration: NOTICE_MS, mascot: 'freude' },
    );
    if (answer.enable && this.plugins.restricted && (await this.confirmTrust())) {
      await this.plugins.setRestricted(false);
    }
    return true;
  }

  private async update(plugin: CommunityPluginInfo): Promise<void> {
    this.busy.add(plugin.id);
    this.render();
    try {
      await this.runInstall(
        () => this.plugins.prepareUpdate(plugin.id),
        (message) => showNotice(this.workbench.document, message, { duration: NOTICE_MS }),
      );
    } finally {
      this.busy.delete(plugin.id);
      this.render();
    }
  }

  /** Sofort, mit Rückgängig; nur ein zu großer Ordner braucht eine Rückfrage. */
  private async uninstall(plugin: CommunityPluginInfo): Promise<void> {
    const name = plugin.manifest?.name ?? plugin.folder;
    const { document, keymap } = this.workbench;
    try {
      let result = await this.plugins.uninstall(plugin.id);
      if (result.state === 'needs-confirmation') {
        const confirmed = await confirmDialog({
          document,
          keymap,
          title: `„${name}“ deinstallieren?`,
          message: `Der Ordner des Plugins ist mit ${Math.round(result.size / 1024 / 1024)} MB zu groß, um ihn für „Rückgängig“ aufzuheben. Er landet im Papierkorb des Systems und lässt sich nur von dort zurückholen.`,
          confirmLabel: 'Deinstallieren',
          warning: true,
        });
        if (!confirmed) return;
        result = await this.plugins.uninstall(plugin.id, { withoutUndo: true });
      }
      if (result.state !== 'removed') return;
      const { restore } = result;
      showNotice(document, `„${name}“ ist deinstalliert.`, {
        duration: NOTICE_MS,
        ...(restore
          ? {
              action: {
                label: 'Rückgängig',
                run: () =>
                  void restore().catch((error: unknown) => {
                    console.error(error);
                    showNotice(
                      document,
                      `„${name}“ ließ sich nicht wiederherstellen: ${describeError(error)}`,
                    );
                  }),
              },
            }
          : {}),
      });
    } catch (error) {
      console.error(error);
      showNotice(document, `„${name}“ ließ sich nicht deinstallieren: ${describeError(error)}`, {
        duration: NOTICE_MS,
      });
    }
  }

  private renderPlugin(plugin: CommunityPluginInfo): void {
    const { manifest } = plugin;
    const setting = new Setting(this.listEl)
      .setName(manifest?.name ?? plugin.folder)
      .setClass('mycel-community-plugin');
    setting.settingEl.dataset['pluginId'] = plugin.id;

    if (manifest) {
      const author = manifest.author ? ` · ${manifest.author}` : '';
      createChild(setting.descEl, 'div', { text: `Version ${manifest.version}${author}` });
      if (manifest.description) createChild(setting.descEl, 'div', { text: manifest.description });
      const capabilitiesEl = createChild(setting.descEl, 'div', 'mycel-plugin-capabilities');
      void this.plugins.capabilities(plugin.id).then((capabilities) => {
        if (capabilities.length === 0) return;
        capabilitiesEl.textContent = `Code-Analyse: ${capabilities
          .map((capability) => CAPABILITY_LABELS[capability])
          .join(', ')}`;
      });
    }
    if (plugin.enabled && !plugin.loaded && this.plugins.restricted && !plugin.error) {
      createChild(setting.descEl, 'div', {
        cls: 'mycel-plugin-status',
        text: 'Aktiviert, aber im eingeschränkten Modus nicht geladen.',
      });
    }
    if (plugin.loading) {
      createChild(setting.descEl, 'div', {
        cls: 'mycel-plugin-status',
        text: 'Startet noch. Zum Abbrechen deaktivieren.',
      });
    }
    if (plugin.source) {
      createChild(setting.descEl, 'div', {
        cls: 'mycel-plugin-source',
        text: `Aus github.com/${plugin.source.repo}`,
      });
    }
    const { update } = plugin;
    if (update?.state === 'current') {
      createChild(setting.descEl, 'div', { cls: 'mycel-plugin-status', text: 'Aktuell.' });
    } else if (update?.state === 'failed') {
      createChild(setting.descEl, 'div', {
        cls: 'mycel-plugin-status mod-warning',
        text: `Keine Update-Suche möglich: ${update.message}`,
      });
    }
    setting.setErrorMessage(plugin.error);
    if (plugin.error) {
      // Traurig, nicht schuldbewusst: Der Fehler ist ein Zustand (`docs/maskottchen/README.md`).
      // Nur in Mycels eigenem Tab; `setErrorMessage` für Plugins bleibt unverändert.
      const errorEl = setting.settingEl.querySelector<HTMLElement>('.setting-item-error');
      errorEl?.classList.add('mycel-plugin-error');
      errorEl?.prepend(
        createMascot(errorEl.ownerDocument, { pose: 'traurig', scale: 1, animate: false }),
      );
    }
    const reporter = this.workbench.issueReporter;
    if (plugin.error && reporter) {
      // Der Weg vom Fehler zur Meldung ohne Umweg (Bauplan 9.2, Zeile 5).
      setting.addButton((button) =>
        button
          .setButtonText('Fehler melden …')
          .onClick(() => reporter.open({ kind: 'plugin', pluginId: plugin.id })),
      );
    }

    if (update?.state === 'available') {
      createChild(setting.descEl, 'div', {
        cls: 'mycel-plugin-update',
        text: `Version ${update.update.version} ist verfügbar.`,
      });
      const busy = this.busy.has(plugin.id);
      setting.addButton((button) =>
        button
          .setButtonText(busy ? 'Lädt …' : 'Aktualisieren …')
          .setCta()
          .setDisabled(busy)
          .onClick(() => void this.update(plugin)),
      );
    }

    setting.addToggle((toggle) =>
      toggle
        .setValue(plugin.enabled)
        .setTooltip(plugin.enabled ? 'Deaktivieren' : 'Aktivieren')
        .setDisabled(manifest === null)
        .onChange((enabled) => this.plugins.setEnabled(plugin.id, enabled)),
    );
    setting.addExtraButton((button) =>
      button
        .setIcon('trash-2')
        .setTooltip('Deinstallieren')
        .onClick(() => void this.uninstall(plugin)),
    );
  }
}
