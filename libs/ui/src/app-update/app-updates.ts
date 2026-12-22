import { DOCUMENT, inject, Service } from '@angular/core';
import { showNotice, type NoticeHandle, type NoticeOptions } from '@mycel/api-v2';
import {
  canDownloadUpdate,
  describeRejectedUpdate,
  describeUpdateCheckError,
  describeUpdateInstallError,
  formatMegabytes,
  parseUpdateOutcome,
  parseUpdateState,
  releasePageUrl,
  shouldNotifyUpdate,
  UPDATE_CHANNELS,
  type UpdateCheckRequest,
  type UpdateState,
  type Unsubscribe,
} from '@mycel/core';
import { VAULT_BRIDGE } from '../session/vault-bridge';

function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} um ${pad(date.getHours())}:${pad(date.getMinutes())} Uhr`;
}

/** Unter Windows installiert ein Programm ohne Fenster; ohne diesen Satz wirkt Mycel abgestürzt. */
function describePause(install: { readonly installsAfterExit: boolean }): string {
  return install.installsAfterExit
    ? ' Das Installieren kann ein paar Minuten dauern, so lange bleibt Mycel geschlossen.'
    : '';
}

/** Ein Satz zum Stand für den Tab „Über Mycel“. */
export function describeUpdateState(state: UpdateState): string {
  const { install } = state;
  switch (install.phase) {
    case 'checking':
      return 'Mycel prüft die Signatur der neuen Version …';
    case 'downloading':
      return `Mycel lädt Version ${install.version}: ${Math.floor(install.received / 1024 / 1024)} von ${formatMegabytes(install.total)}. Du kannst weiterarbeiten.`;
    case 'ready':
      return `Version ${install.version} ist geladen und geprüft. ${
        install.onQuit
          ? 'Mycel installiert sie beim Beenden.'
          : 'Vor dem Neustart sichert Mycel deine Notizen.'
      }${describePause(install)}`;
  }
  const parts: string[] = [];
  if (install.phase === 'idle' && install.error) {
    parts.push(describeUpdateInstallError(install.error));
  }
  if (state.available) {
    parts.push(
      `Version ${state.available.version} ist erschienen${state.available.prerelease ? ' (Vorabversion)' : ''}; du nutzt ${state.current}.`,
      state.available.signature === 'valid'
        ? 'Ihre Signatur ist gültig.'
        : 'Sie ist nicht signiert, Mycel kann ihre Echtheit nicht prüfen.',
    );
  }
  if (state.rejected) parts.push(describeRejectedUpdate(state.rejected));
  if (state.error) parts.push(describeUpdateCheckError(state.error));
  else if (!state.available && !state.rejected && state.lastCheck !== null)
    parts.push('Mycel ist aktuell.');
  parts.push(
    state.lastCheck === null
      ? 'Bisher nicht gesucht.'
      : `Zuletzt gesucht am ${formatDate(state.lastCheck)}.`,
  );
  return parts.join(' ');
}

/**
 * Neue Versionen (Bauplan 9.2, Zeile 6). Suche, Download und Installation macht der Main-Prozess;
 * dieser Dienst fragt beim Start nach, zeigt zu jeder neuen Version einmal einen Hinweis und bedient
 * den Tab „Über Mycel“. Wo Mycel sich nicht selbst ersetzen kann, führt der Hinweis zur Seite des
 * Release. Ohne Electron (Browser, Unit-Tests) liefert er `null`.
 */
@Service()
export class AppUpdates {
  private readonly bridge = inject(VAULT_BRIDGE);
  private readonly document = inject(DOCUMENT);
  private readonly listeners = new Set<(state: UpdateState) => void>();
  private phase: UpdateState['install']['phase'] | null = null;
  /** Der Hinweis zum aktuellen Stand; ein neuer Stand löst ihn ab. */
  private notice: NoticeHandle | null = null;

  constructor() {
    this.bridge?.onUpdateChanged?.((value) => this.follow(parseUpdateState(value)));
  }

  /** Meldet jeden neuen Stand aus dem Main-Prozess, etwa den Fortschritt beim Laden. */
  onChange(listener: (state: UpdateState) => void): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Stand ohne Anfrage an GitHub. */
  status(): Promise<UpdateState | null> {
    return this.call(UPDATE_CHANNELS.status);
  }

  /**
   * Beim Start: sagt, was aus einem Update geworden ist, fragt, wenn es fällig ist, und weist auf
   * eine neue Version hin.
   */
  async checkOnStart(): Promise<void> {
    await this.reportOutcome();
    const request: UpdateCheckRequest = { force: false };
    const state = await this.call(UPDATE_CHANNELS.check, request);
    if (state) await this.notify(state);
  }

  /** „Jetzt suchen“: fragt sofort, auch wenn die Abfrage beim Start aus ist. */
  async checkNow(): Promise<UpdateState | null> {
    const request: UpdateCheckRequest = { force: true };
    const state = await this.call(UPDATE_CHANNELS.check, request);
    if (state) await this.notify(state);
    return state;
  }

  setEnabled(enabled: boolean): Promise<UpdateState | null> {
    return this.call(UPDATE_CHANNELS.setEnabled, enabled);
  }

  /** Lädt die neueste Version; den Fortschritt meldet {@link onChange}. */
  download(): Promise<UpdateState | null> {
    return this.call(UPDATE_CHANNELS.download);
  }

  cancelDownload(): Promise<UpdateState | null> {
    return this.call(UPDATE_CHANNELS.cancelDownload);
  }

  /** Sichert, schließt, installiert und startet neu. */
  installNow(): Promise<UpdateState | null> {
    return this.call(UPDATE_CHANNELS.installNow);
  }

  installOnQuit(): Promise<UpdateState | null> {
    return this.call(UPDATE_CHANNELS.installOnQuit);
  }

  /** Öffnet die Seite des Release; der Main-Prozess reicht `https:` an den Browser des Systems. */
  openRelease(url: string): void {
    void this.document.defaultView?.open(url, '_blank');
  }

  private async notify(state: UpdateState): Promise<void> {
    if (!shouldNotifyUpdate(state)) return;
    const { available } = state;
    const openRelease = () => this.openRelease(available.url);
    // Bleibt bis zum Klick stehen: Er kommt je Version nur einmal.
    this.replaceNotice(`Mycel ${available.version} ist erschienen. Du nutzt ${state.current}.`, {
      duration: 0,
      mascot: 'schaut',
      ...(canDownloadUpdate(state)
        ? {
            action: {
              label: `Herunterladen (${formatMegabytes(state.available.size)})`,
              run: () => void this.downloadFromNotice(),
            },
            secondaryAction: { label: 'Was ist neu', run: openRelease, keepOpen: true },
          }
        : { action: { label: 'Release ansehen', run: openRelease } }),
    });
    await this.call(UPDATE_CHANNELS.markNotified, available.version);
  }

  private async downloadFromNotice(): Promise<void> {
    const state = await this.download();
    if (state?.install.phase !== 'checking' && state?.install.phase !== 'downloading') return;
    this.replaceNotice(
      'Mycel lädt die neue Version. Den Fortschritt siehst du unter Einstellungen → Über Mycel.',
      { mascot: 'denkt' },
    );
  }

  /** Neuer Stand aus dem Main-Prozess: an den Tab weiterreichen und Übergänge als Hinweis zeigen. */
  private follow(state: UpdateState): void {
    for (const listener of this.listeners) listener(state);
    const { install } = state;
    const before = this.phase;
    this.phase = install.phase;
    if (install.phase === 'ready') {
      if (install.onQuit) this.replaceNotice(null);
      else if (before !== 'ready') this.offerInstall(install);
    } else if (install.phase === 'idle' && install.error && before !== 'idle') {
      const { error } = install;
      const reason =
        error.code === 'check' && state.error ? ` ${describeUpdateCheckError(state.error)}` : '';
      this.replaceNotice(`${describeUpdateInstallError(error)}${reason}`, {
        duration: 0,
        mascot: 'traurig',
      });
    }
  }

  private offerInstall(install: {
    readonly version: string;
    readonly installsAfterExit: boolean;
  }): void {
    const text = `Mycel ${install.version} ist geladen und geprüft.${describePause(install)}`;
    this.replaceNotice(text, {
      duration: 0,
      mascot: 'freude',
      action: { label: 'Neu starten und aktualisieren', run: () => void this.installNow() },
      secondaryAction: {
        label: 'Beim Beenden aktualisieren',
        run: () => void this.installOnQuit(),
      },
    });
  }

  /** Sagt nach dem Neustart einmal, ob das Update gelungen ist. */
  private async reportOutcome(): Promise<void> {
    const outcome = parseUpdateOutcome(await this.invoke(UPDATE_CHANNELS.started));
    if (outcome?.kind === 'updated') {
      this.replaceNotice(`Mycel ist jetzt auf Version ${outcome.version}.`, {
        duration: 0,
        mascot: 'freude',
        action: {
          label: 'Was ist neu',
          run: () => this.openRelease(releasePageUrl(outcome.version)),
        },
      });
    } else if (outcome?.kind === 'failed') {
      showNotice(
        this.document,
        `Mycel läuft weiter mit der bisherigen Version. ${describeUpdateInstallError(outcome.error)}`,
        { duration: 0, mascot: 'traurig' },
      );
    }
  }

  private replaceNotice(message: string | null, options: NoticeOptions = {}): void {
    this.notice?.hide();
    this.notice = message === null ? null : showNotice(this.document, message, options);
  }

  private async call(channel: string, ...args: unknown[]): Promise<UpdateState | null> {
    const answer = await this.invoke(channel, ...args);
    return answer === null ? null : parseUpdateState(answer);
  }

  private async invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    if (!this.bridge) return null;
    try {
      return await this.bridge.invoke(channel, ...args);
    } catch (error) {
      console.error('Suche nach neuen Versionen gescheitert:', error);
      return null;
    }
  }
}
