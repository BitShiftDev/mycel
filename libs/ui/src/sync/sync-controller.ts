import { confirmDialog, showNotice, type Workspace } from '@mycel/api-v2';
import {
  describeError,
  isOfflineError,
  syncVault,
  type SyncReport,
  type SyncTarget,
  type VaultSyncTransport,
} from '@mycel/core';
import type { CorePluginContext } from '../session/core-plugin';
import { saveOpenViews } from '../session/save-open-views';
import { waitForSync } from './closing-sync';
import { showConflicts } from './show-conflicts';
import type { SyncConsent } from './sync-consent';
import { SyncSchedule } from './sync-schedule';

/** Texte zum Ergebnis; sie laden erst mit dem ersten Abgleich, um das Startbundle zu schonen. */
type SyncMessages = typeof import('./sync-messages');

/** Länger als üblich: Wer auf einen Fehler wartet, schaut nicht immer gerade hin. */
const LONG_NOTICE_MS = 15_000;

export interface SyncControllerOptions {
  readonly context: CorePluginContext;
  readonly transport: VaultSyncTransport;
  readonly consent: SyncConsent;
  /** Zeigt den Stand in der Statusleiste. */
  readonly show: (text: string, detail: string) => void;
  /** Sagt dem Main-Prozess, dass das Schließen noch dauert. */
  readonly reportCloseProgress: () => void;
}

/**
 * Lässt den Sync für einen geöffneten Vault laufen, auf Klick oder von selbst (Git-Sync, Phasen 2
 * und 3). Von selbst nur, wenn der Nutzer das für diesen Vault eingeschaltet und das Ziel bestätigt
 * hat; dann melden sich Erfolge nur in der Statusleiste.
 */
export class SyncController {
  private readonly schedule = new SyncSchedule(() => void this.sync('automatic'));
  private readonly transport: VaultSyncTransport;
  private workspace: Workspace | null = null;
  private running: Promise<void> | null = null;
  private isClosed = false;
  /** Vor dem Schließen lief der letzte Abgleich schon. */
  private isFinished = false;
  /** Fremde Änderungen kommen gerade in den Ordner; sie zählen nicht als eigene. */
  private isApplying = false;
  /** Zuletzt gemeldete Fehler und ausgelassene Dateien, damit nicht jeder Abgleich sie wiederholt. */
  private reportedError: string | null = null;
  private reportedSkipped = '';

  constructor(private readonly options: SyncControllerOptions) {
    const { transport } = options;
    this.transport = {
      target: () => transport.target(),
      prepare: (step) => transport.prepare(step),
      apply: () => {
        // Bis `publish` ruht das Speichern im Vault: Jede Meldung stammt solange vom Sync.
        this.isApplying = true;
        return transport.apply();
      },
      publish: (step) => {
        this.isApplying = false;
        return transport.publish(step);
      },
    };
  }

  get isRunning(): boolean {
    return this.running !== null;
  }

  get canRun(): boolean {
    return this.workspace !== null && !this.isRunning;
  }

  get isAutomatic(): boolean {
    return this.options.consent.isAutomatic;
  }

  /** Der Vault ist offen. Ist der automatische Sync an, beginnt er gleich. */
  open(workspace: Workspace): void {
    const { context } = this.options;
    const { vault, disposables, workbench } = context;
    this.workspace = workspace;
    disposables.add(vault.on(() => this.changed()));
    const view = workbench.document.defaultView;
    const onFocus = () => this.schedule.focused();
    const onOnline = () => this.schedule.online();
    view?.addEventListener('focus', onFocus);
    view?.addEventListener('online', onOnline);
    disposables.add(() => {
      view?.removeEventListener('focus', onFocus);
      view?.removeEventListener('online', onOnline);
    });
    if (this.isAutomatic) this.startAutomatic();
  }

  /** Abgleich auf Klick. */
  run(): void {
    if (this.canRun) void this.sync('manual');
  }

  /**
   * Der Vault ist frisch verbunden. Der Assistent hat `address` gezeigt und gesagt, was dorthin
   * geht; nur wenn Git wirklich dorthin zeigt, zählt das als Zustimmung.
   */
  async connected(address: string): Promise<void> {
    try {
      const target = await this.transport.target();
      if (this.isClosed) return;
      if (target.address === address) this.options.consent.give(target);
      await this.sync('manual', true);
    } catch (error) {
      if (!this.isClosed) this.showFailure(error, 'manual');
    }
  }

  /** Schaltet den automatischen Sync um; liefert, was danach gilt. */
  async setAutomatic(value: boolean): Promise<boolean> {
    const { consent, context } = this.options;
    if (!value) {
      consent.isAutomatic = false;
      this.schedule.stop();
      return false;
    }
    try {
      // Während eines Abgleichs nimmt der Main-Prozess keine zweite Anfrage an.
      await this.running;
      if (!(await this.confirm(await this.transport.target())) || this.isClosed) return false;
    } catch (error) {
      if (this.isClosed) return false;
      this.showFailure(error, 'manual');
      return false;
    }
    consent.isAutomatic = true;
    showNotice(context.workbench.document, 'Dieser Vault synchronisiert sich jetzt von selbst.');
    this.startAutomatic();
    return true;
  }

  /** Vor dem Schließen: lädt hoch, was noch aussteht. Ein zweiter Aufruf tut nichts mehr. */
  async finish(): Promise<void> {
    if (this.isFinished || !this.workspace) return;
    this.isFinished = true;
    const { context, reportCloseProgress } = this.options;
    const { workbench } = context;
    if (!this.isAutomatic) return;
    this.schedule.stop();
    const isOffline = workbench.document.defaultView?.navigator.onLine === false;
    if (!this.isRunning && (!this.schedule.hasChanges || isOffline)) return;
    const last = async () => {
      await this.running;
      if (this.schedule.hasChanges && !this.isClosed) await this.sync('automatic');
    };
    if (!(await waitForSync(workbench, last(), reportCloseProgress))) this.close();
  }

  /** Beginnt keinen weiteren Schritt mehr. */
  close(): void {
    this.isClosed = true;
    this.workspace = null;
    this.schedule.stop();
  }

  private startAutomatic(): void {
    this.schedule.start();
    if (!this.isRunning) void this.sync('automatic');
  }

  private changed(): void {
    if (this.isApplying) return;
    const isFirst = !this.schedule.hasChanges;
    this.schedule.changed();
    if (isFirst && this.isAutomatic && !this.isRunning && this.reportedError === null) {
      this.options.show(
        'Änderungen offen',
        'Mycel lädt sie nach einer Schreibpause hoch. Klicken gleicht sofort ab.',
      );
    }
  }

  /** Ein Abgleich; Fehler zeigt er selbst und wirft nie. */
  private sync(mode: 'manual' | 'automatic', isNew = false): Promise<void> {
    if (this.running) return this.running;
    const running = this.attempt(mode, isNew)
      .catch((error: unknown) => {
        if (!this.isClosed) this.showFailure(error, mode);
      })
      .finally(() => {
        this.isApplying = false;
        this.running = null;
      });
    this.running = running;
    return running;
  }

  private async attempt(mode: 'manual' | 'automatic', isNew: boolean): Promise<void> {
    const { context, consent, show } = this.options;
    const { workspace } = this;
    if (!workspace) return;
    let end: ((succeeded: boolean) => void) | null = null;
    let isDone = false;
    try {
      const target = await this.transport.target();
      if (this.isClosed) return;
      const isFirstTime = !consent.isGiven(target);
      if (isFirstTime && mode === 'automatic') {
        // Das Repository zeigt inzwischen woandershin. Dorthin geht nichts ohne neue Zustimmung.
        this.schedule.stop();
        show(
          'Sync angehalten',
          `Der Vault geht jetzt nach ${target.address} (Branch „${target.branch}“). Klicken, um ` +
            'das zu bestätigen.',
        );
        return;
      }
      if (!(await this.confirm(target)) || this.isClosed) return;
      show('Synchronisiert …', 'Der Abgleich läuft.');
      const unsaved = await saveOpenViews(workspace);
      if (unsaved) throw new Error(`${unsaved} Es wurde nichts synchronisiert.`);
      end = this.schedule.begin();
      const report = await syncVault(context.vault, this.transport, {
        isCancelled: () => this.isClosed,
        isUnattended: mode === 'automatic',
      });
      if (!report) return;
      isDone = true;
      const messages = await import('./sync-messages');
      if (this.isClosed) return;
      this.showReport(workspace, report, mode, messages);
      if (mode === 'manual' && (isFirstTime || isNew) && !this.isAutomatic) this.offerAutomatic();
      // Nach „Sync angehalten“ hat der Klick das neue Ziel bestätigt.
      if (mode === 'manual' && this.isAutomatic && !this.isFinished) this.schedule.start();
    } catch (error) {
      // Scheitert es schon vor dem Beginn, zählt das für den nächsten Versuch genauso.
      if (!this.isClosed) end ??= this.schedule.begin();
      throw error;
    } finally {
      this.isApplying = false;
      end?.(isDone);
    }
  }

  private async confirm(target: SyncTarget): Promise<boolean> {
    const { consent, context } = this.options;
    if (consent.isGiven(target)) return true;
    const { document, keymap } = context.workbench;
    const isConfirmed = await confirmDialog({
      document,
      keymap,
      title: 'Diesen Vault synchronisieren?',
      message:
        `Mycel lädt alle Dateien dieses Vaults nach ${target.address} (Branch „${target.branch}“) ` +
        'hoch und holt von dort die Änderungen deiner anderen Geräte. Was in .gitignore steht, bleibt ' +
        'hier. Dabei laufen auch Programme, die in den Git-Einstellungen dieses Ordners stehen; ' +
        'bestätige das nur für Vaults, denen du vertraust. Mycel fragt für dieses Ziel nur einmal.',
      confirmLabel: 'Synchronisieren',
    });
    if (isConfirmed) consent.give(target);
    return isConfirmed;
  }

  private offerAutomatic(): void {
    showNotice(
      this.options.context.workbench.document,
      'Soll dieser Vault sich künftig von selbst synchronisieren? Mycel gleicht dann beim Öffnen, ' +
        'in Schreibpausen und vor dem Beenden ab.',
      {
        duration: 0,
        action: { label: 'Einschalten', run: () => void this.setAutomatic(true) },
        secondaryAction: { label: 'Nicht jetzt', run: () => undefined },
      },
    );
  }

  private showFailure(error: unknown, mode: 'manual' | 'automatic'): void {
    const { context, show } = this.options;
    const reason = describeError(error);
    const isOffline = isOfflineError(error);
    if (isOffline) console.warn('Synchronisieren verschoben, der Server ist nicht erreichbar.');
    else console.error('Synchronisieren gescheitert:', error);
    if (isOffline && this.isAutomatic) {
      show(
        'Offline',
        'Mycel gleicht ab, sobald der Server erreichbar ist. Klicken versucht es jetzt.',
      );
    } else {
      show('Nicht synchronisiert', `${reason} Klicken versucht es erneut.`);
    }
    // Von selbst stört nur, was der Nutzer beheben muss, und das nur einmal.
    const isKnown = isOffline || this.reportedError === reason;
    this.reportedError = reason;
    if (mode === 'automatic' && isKnown) return;
    showNotice(context.workbench.document, `Synchronisieren ist gescheitert. ${reason}`, {
      duration: mode === 'automatic' ? 0 : LONG_NOTICE_MS,
    });
  }

  private showReport(
    workspace: Workspace,
    report: SyncReport,
    mode: 'manual' | 'automatic',
    { describeConflicts, describeKept, describeReport, describeSkipped }: SyncMessages,
  ): void {
    const { context, show } = this.options;
    const { workbench, vault } = context;
    const { document } = workbench;
    const { conflicts, kept, skipped } = report;
    this.reportedError = null;
    const time = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    show(`Synchronisiert um ${time}`, `${describeReport(report)} Klicken gleicht erneut ab.`);
    if (mode === 'manual') showNotice(document, describeReport(report));
    if (conflicts.length > 0) {
      // Kopien in versteckten Ordnern wie `.mycel/` kennt die Konfliktansicht nicht.
      const copy = conflicts.map((entry) => entry.copy).find((path) => vault.getFile(path));
      showNotice(document, describeConflicts(conflicts), {
        duration: 0,
        ...(copy === undefined
          ? {}
          : {
              action: {
                label: 'Vergleichen',
                run: () =>
                  void showConflicts(workspace, copy).catch((error: unknown) =>
                    showNotice(document, describeError(error)),
                  ),
              },
            }),
      });
    }
    if (kept.length > 0) showNotice(document, describeKept(kept), { duration: LONG_NOTICE_MS });
    const skippedKey = skipped.map(({ path }) => path).join('\n');
    if (skipped.length > 0 && (mode === 'manual' || skippedKey !== this.reportedSkipped)) {
      showNotice(document, describeSkipped(skipped), { duration: LONG_NOTICE_MS });
    }
    this.reportedSkipped = skippedKey;
  }
}
