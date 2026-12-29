import { t } from '@mycel/i18n';
import { confirmDialog, showNotice, type Workspace } from '@mycel/api-v2';
import {
  describeError,
  isOfflineError,
  isStaleLockError,
  syncVault,
  type SyncTarget,
  type VaultSyncTransport,
} from '@mycel/core';
import type { CorePluginContext } from '../session/core-plugin';
import { saveOpenViews } from '../session/save-open-views';
import type { SyncConsent } from './sync-consent';
import { readPreferences, SYNC_PREFERENCES_KEY, type SyncPreferences } from './sync-preferences';
import { SyncSchedule } from './sync-schedule';
import type { VaultStorage } from './vault-storage';

/** Ergebnis und Verlauf; sie laden erst mit dem ersten Abgleich, um das Startbundle zu schonen. */
const loadResults = () => import('./sync-results');

type SyncMode = 'manual' | 'automatic';

/** Länger als üblich: Wer auf einen Fehler wartet, schaut nicht immer gerade hin. */
const LONG_NOTICE_MS = 15_000;
const MINUTE_MS = 60_000;
/** Bis dahin sind offene Texte im Vault. */
const LEAVE_DELAY_MS = 300;

export interface SyncControllerOptions {
  readonly context: CorePluginContext;
  readonly transport: VaultSyncTransport;
  readonly consent: SyncConsent;
  readonly storage: VaultStorage;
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
  private readonly schedule = new SyncSchedule(
    () => void this.sync('automatic'),
    () => {
      const { gap, idle } = this.preferences;
      return { min: gap * MINUTE_MS, idle: idle === 0 ? Infinity : idle * MINUTE_MS };
    },
  );
  private readonly listeners = new Set<() => void>();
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
      unlock: () => transport.unlock(),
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

  get preferences(): SyncPreferences {
    return readPreferences(this.options.storage);
  }

  /** Gilt sofort, auch für den schon geplanten Abgleich. */
  setPreferences(changes: Partial<SyncPreferences>): void {
    this.options.storage.write(SYNC_PREFERENCES_KEY, { ...this.preferences, ...changes });
    this.schedule.gapsChanged();
  }

  /** Meldet Beginn und Ende jedes Abgleichs; liefert, was das Melden beendet. */
  onRun(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Zeigt offene Konflikte. */
  async showConflicts(): Promise<void> {
    const { showConflicts } = await import('./show-conflicts');
    if (this.workspace) await showConflicts(this.workspace, null);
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

  /** Mycel ist auf dem Handy wieder vorn. */
  resume(): void {
    this.schedule.resumed();
  }

  /**
   * Der Nutzer wechselt auf dem Handy die App. Android beendet Mycel danach, wann es will; einen
   * Moment zum Hochladen lässt es aber.
   */
  leave(): void {
    // Offene Texte sichert Mycel im selben Moment; erst danach steht fest, was offen ist.
    setTimeout(() => {
      const isWanted = this.isAutomatic && this.preferences.onQuit && this.schedule.hasChanges;
      const { defaultView } = this.options.context.workbench.document;
      if (isWanted && this.canRun && defaultView?.navigator.onLine !== false) {
        void this.sync('automatic');
      }
    }, LEAVE_DELAY_MS);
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
    showNotice(context.workbench.document, t('sync.nowAutomatic'));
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
    if (!this.preferences.onQuit) return;
    const isOffline = workbench.document.defaultView?.navigator.onLine === false;
    if (!this.isRunning && (!this.schedule.hasChanges || isOffline)) return;
    const last = async () => {
      await this.running;
      if (this.schedule.hasChanges && !this.isClosed) await this.sync('automatic');
    };
    const { waitForSync } = await import('./closing-sync');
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
      this.options.show(t('sync.pending'), t('sync.pendingHint'));
    }
  }

  /** Ein Abgleich; Fehler zeigt er selbst und wirft nie. */
  private sync(mode: SyncMode, isNew = false): Promise<void> {
    if (this.running) return this.running;
    const running = this.attempt(mode, isNew)
      .catch(async (error: unknown) => {
        if (this.isClosed) return;
        this.showFailure(error, mode);
        (await loadResults()).recordFailure(this.options.storage, error, mode === 'automatic');
      })
      .catch((error: unknown) => console.error('Verlauf des Syncs nicht gespeichert:', error))
      .finally(() => {
        this.isApplying = false;
        this.running = null;
        this.notify();
      });
    this.running = running;
    this.notify();
    return running;
  }

  private async attempt(mode: SyncMode, isNew: boolean): Promise<void> {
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
          t('sync.paused'),
          t('sync.pausedHint', { address: target.address, branch: target.branch }),
        );
        return;
      }
      if (!(await this.confirm(target)) || this.isClosed) return;
      show(t('sync.running'), t('sync.runningHint'));
      const unsaved = await saveOpenViews(workspace);
      if (unsaved) throw new Error(t('sync.nothingSynced', { reason: unsaved }));
      end = this.schedule.begin();
      const report = await syncVault(context.vault, this.transport, {
        isCancelled: () => this.isClosed,
        isUnattended: mode === 'automatic',
      });
      if (!report) return;
      isDone = true;
      const { recordReport, showReport } = await loadResults();
      recordReport(this.options.storage, report, mode === 'automatic');
      if (this.isClosed) return;
      this.reportedError = null;
      this.reportedSkipped = showReport({
        context,
        workspace,
        report,
        show,
        isManual: mode === 'manual',
        reportedSkipped: this.reportedSkipped,
      });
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
      title: t('sync.confirmTitle'),
      message: t('sync.confirmText', { address: target.address, branch: target.branch }),
      confirmLabel: t('sync.action'),
    });
    if (isConfirmed) consent.give(target);
    return isConfirmed;
  }

  private offerAutomatic(): void {
    showNotice(this.options.context.workbench.document, t('sync.offerAutomatic'), {
      duration: 0,
      action: { label: t('sync.turnOn'), run: () => void this.setAutomatic(true) },
      secondaryAction: { label: t('sync.notNow'), run: () => undefined },
    });
  }

  private showFailure(error: unknown, mode: SyncMode): void {
    const { context, show } = this.options;
    const reason = describeError(error);
    const isOffline = isOfflineError(error);
    if (isOffline) console.warn('Synchronisieren verschoben, der Server ist nicht erreichbar.');
    else console.error('Synchronisieren gescheitert:', error);
    if (isOffline && this.isAutomatic) {
      show(t('sync.offline'), t('sync.offlineHint'));
    } else {
      show(t('sync.notSynced'), t('sync.clickToRetry', { reason }));
    }
    // Von selbst stört nur, was der Nutzer beheben muss, und das nur einmal.
    const isKnown = isOffline || this.reportedError === reason;
    this.reportedError = reason;
    if (mode === 'automatic' && isKnown) return;
    const isLocked = isStaleLockError(error);
    showNotice(context.workbench.document, t('sync.failed', { reason }), {
      duration: mode === 'automatic' || isLocked ? 0 : LONG_NOTICE_MS,
      ...(isLocked
        ? { action: { label: t('sync.removeLock'), run: () => void this.unlock() } }
        : {}),
    });
  }

  /** Räumt die Sperre weg und gleicht gleich ab. */
  private async unlock(): Promise<void> {
    try {
      await this.running;
      if (this.isClosed) return;
      await this.transport.unlock();
    } catch (error) {
      if (!this.isClosed) this.showFailure(error, 'manual');
      return;
    }
    await this.sync('manual');
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}
