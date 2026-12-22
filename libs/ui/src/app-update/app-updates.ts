import { DOCUMENT, inject, Service } from '@angular/core';
import { showNotice } from '@mycel/api-v2';
import {
  describeRejectedUpdate,
  describeUpdateCheckError,
  parseUpdateState,
  shouldNotifyUpdate,
  UPDATE_CHANNELS,
  type UpdateCheckRequest,
  type UpdateState,
} from '@mycel/core';
import { VAULT_BRIDGE } from '../session/vault-bridge';

function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} um ${pad(date.getHours())}:${pad(date.getMinutes())} Uhr`;
}

/** Ein Satz zum Stand für den Tab „Über Mycel“. */
export function describeUpdateState(state: UpdateState): string {
  const parts: string[] = [];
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
 * Hinweis auf neue Versionen (Bauplan 9.2, Zeile 6). Den Zeitplan und die Anfrage an GitHub hält
 * der Main-Prozess; dieser Dienst fragt beim Start nach, zeigt zu jeder neuen Version einmal einen
 * Hinweis mit Link zur Seite des Release und bedient den Tab „Über Mycel“. Ohne Electron (Browser,
 * Unit-Tests) liefert er `null`.
 */
@Service()
export class AppUpdates {
  private readonly bridge = inject(VAULT_BRIDGE);
  private readonly document = inject(DOCUMENT);

  /** Stand ohne Anfrage an GitHub. */
  status(): Promise<UpdateState | null> {
    return this.call(UPDATE_CHANNELS.status);
  }

  /** Beim Start: fragt, wenn es fällig ist, und weist auf eine neue Version hin. */
  async checkOnStart(): Promise<void> {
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

  /** Öffnet die Seite des Release; der Main-Prozess reicht `https:` an den Browser des Systems. */
  openRelease(url: string): void {
    void this.document.defaultView?.open(url, '_blank');
  }

  private async notify(state: UpdateState): Promise<void> {
    if (!shouldNotifyUpdate(state)) return;
    const { available } = state;
    // Bleibt bis zum Klick stehen: Er kommt je Version nur einmal.
    showNotice(
      this.document,
      `Mycel ${available.version} ist erschienen. Du nutzt ${state.current}.`,
      {
        duration: 0,
        mascot: 'schaut',
        action: { label: 'Release ansehen', run: () => this.openRelease(available.url) },
      },
    );
    await this.call(UPDATE_CHANNELS.markNotified, available.version);
  }

  private async call(channel: string, ...args: unknown[]): Promise<UpdateState | null> {
    if (!this.bridge) return null;
    try {
      return parseUpdateState(await this.bridge.invoke(channel, ...args));
    } catch (error) {
      console.error('Suche nach neuen Versionen gescheitert:', error);
      return null;
    }
  }
}
