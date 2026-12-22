import { VAULT_CHANNELS, type CloseReport } from '@mycel/core';

/** Der Teil von `BrowserWindow`, den der Schließ-Wächter braucht. */
export interface GuardedWindow {
  readonly webContents: {
    readonly id: number;
    send(channel: string, ...args: unknown[]): void;
    isDestroyed(): boolean;
  };
  isDestroyed(): boolean;
  on(event: 'close', listener: (event: { preventDefault(): void }) => void): unknown;
  close(): void;
}

/** Der Teil von `ipcMain`, den der Schließ-Wächter braucht. */
export interface GuardIpcMain {
  on(
    channel: string,
    listener: (event: { readonly sender: { readonly id: number } }, report?: CloseReport) => void,
  ): unknown;
}

export interface WindowCloseGuardOptions {
  readonly ipcMain: GuardIpcMain;
  /**
   * Wie lange der Main-Prozess auf den Renderer wartet, bevor das Fenster trotzdem schließt: Ein
   * hängender Renderer darf die App nicht festhalten. `closeProgress` lässt die Zeit neu beginnen.
   */
  readonly timeoutMs?: number;
  /**
   * Fragt nach, wenn das Sichern scheiterte. `true`: trotzdem schließen, `false`: Fenster
   * behalten. Ohne Angabe schließt das Fenster.
   */
  readonly confirmDiscard?: (error: string) => Promise<boolean>;
  /** Das Fenster bleibt nach der Rückfrage offen; ein begonnenes Beenden ist damit abgesagt. */
  readonly onKeepOpen?: () => void;
  readonly onTimeout?: () => void;
}

/** Wartezeit auf das Sichern im Renderer; reicht für Layout, Editoren und das Entladen von Plugins. */
export const DEFAULT_CLOSE_TIMEOUT_MS = 10_000;

/**
 * Hält das Schließen eines Fensters an, bis der Renderer gesichert hat (Bauplan 9.1, Punkt 8):
 * Das erste `close` wird abgebrochen und als `closeRequest` an den Renderer geschickt; sobald er
 * `closeReady` meldet (oder die Zeit abläuft), schließt das Fenster ohne weitere Rückfrage. Weitere
 * Versuche währenddessen ändern nichts. Meldet der Renderer einen Fehler, fragt `confirmDiscard`;
 * bei „nein“ bleibt das Fenster offen, und der nächste Schließversuch beginnt von vorn.
 */
export function guardWindowClose(window: GuardedWindow, options: WindowCloseGuardOptions): void {
  const { ipcMain, timeoutMs = DEFAULT_CLOSE_TIMEOUT_MS } = options;
  let state: 'open' | 'waiting' | 'closing' = 'open';
  let timer: ReturnType<typeof setTimeout> | null = null;

  const finish = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (state === 'closing') return;
    state = 'closing';
    if (!window.isDestroyed()) window.close();
  };

  const onReady = (event: { readonly sender: { readonly id: number } }, report?: CloseReport) => {
    if (state !== 'waiting' || event.sender.id !== window.webContents.id) return;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const error = report?.error;
    if (!error || !options.confirmDiscard) return finish();
    void options.confirmDiscard(error).then((discard) => {
      if (discard) return finish();
      state = 'open';
      options.onKeepOpen?.();
    });
  };

  const wait = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      options.onTimeout?.();
      finish();
    }, timeoutMs);
  };

  ipcMain.on(VAULT_CHANNELS.closeProgress, (event) => {
    if (state === 'waiting' && timer !== null && event.sender.id === window.webContents.id) wait();
  });
  // Einmal anmelden: Bei „nein“ in der Rückfrage bleibt das Fenster offen und schließt später erneut.
  ipcMain.on(VAULT_CHANNELS.closeReady, onReady);

  window.on('close', (event) => {
    if (state === 'closing') return;
    event.preventDefault();
    if (state === 'waiting') return;
    if (window.webContents.isDestroyed()) return finish();
    state = 'waiting';
    wait();
    window.webContents.send(VAULT_CHANNELS.closeRequest);
  });
}
