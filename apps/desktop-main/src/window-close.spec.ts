import { VAULT_CHANNELS, type CloseReport } from '@mycel/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardWindowClose, type GuardedWindow } from './window-close';

type ReadyListener = (event: { sender: { id: number } }, report?: CloseReport) => void;

/** Nachbau von Fenster und `ipcMain`; `requestClose` verhält sich wie `window.close()` von außen. */
function setup(
  options: {
    confirmDiscard?: (error: string) => Promise<boolean>;
    onKeepOpen?: () => void;
  } = {},
) {
  const listeners = new Map<string, ReadyListener>();
  let closeListener: ((event: { preventDefault(): void }) => void) | null = null;
  const sent: string[] = [];
  const state = { destroyed: false, contentsDestroyed: false, closed: 0, prevented: 0 };
  const window: GuardedWindow = {
    webContents: {
      id: 7,
      send: (channel) => void sent.push(channel),
      isDestroyed: () => state.contentsDestroyed,
    },
    isDestroyed: () => state.destroyed,
    on: (_event, listener) => void (closeListener = listener),
    close: () => {
      state.closed++;
      requestClose();
    },
  };
  /** Ein Schließversuch; `true`, wenn das Fenster wirklich zugeht. */
  function requestClose(): boolean {
    let prevented = false;
    closeListener?.({
      preventDefault: () => {
        prevented = true;
        state.prevented++;
      },
    });
    return !prevented;
  }
  const onTimeout = vi.fn();
  guardWindowClose(window, {
    ipcMain: { on: (channel, listener) => void listeners.set(channel, listener as ReadyListener) },
    timeoutMs: 1000,
    onTimeout,
    ...options,
  });
  return {
    sent,
    state,
    onTimeout,
    requestClose,
    answer: (report?: CloseReport, senderId = 7) =>
      listeners.get(VAULT_CHANNELS.closeReady)?.({ sender: { id: senderId } }, report),
    progress: (senderId = 7) =>
      listeners.get(VAULT_CHANNELS.closeProgress)?.({ sender: { id: senderId } }),
  };
}

describe('guardWindowClose', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('holds the window back and asks the renderer to save first', () => {
    const { requestClose, sent, state } = setup();

    expect(requestClose()).toBe(false);
    expect(sent).toEqual([VAULT_CHANNELS.closeRequest]);
    expect(state.closed).toBe(0);
  });

  it('closes once the renderer reports that everything is saved', () => {
    const { requestClose, answer, state } = setup();
    requestClose();

    answer();

    expect(state.closed).toBe(1);
  });

  it('asks the renderer only once while it is still saving', () => {
    const { requestClose, sent } = setup();

    requestClose();
    requestClose();
    requestClose();

    expect(sent).toHaveLength(1);
  });

  it('ignores answers from other windows', () => {
    const { requestClose, answer, state } = setup();
    requestClose();

    answer(undefined, 99);

    expect(state.closed).toBe(0);
  });

  it('closes anyway when the renderer does not answer in time', () => {
    const { requestClose, onTimeout, state } = setup();
    requestClose();

    vi.advanceTimersByTime(1000);

    expect(onTimeout).toHaveBeenCalledOnce();
    expect(state.closed).toBe(1);
  });

  it('wartet weiter, solange der Renderer meldet, dass er noch sichert', () => {
    const { requestClose, progress, state } = setup();
    progress();
    requestClose();
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(900);
      progress();
    }
    expect(state.closed).toBe(0);
    vi.advanceTimersByTime(900);
    progress(99);
    vi.advanceTimersByTime(100);
    expect(state.closed).toBe(1);
  });

  it('does not close twice when the answer comes after the timeout', () => {
    const { requestClose, answer, state } = setup();
    requestClose();
    vi.advanceTimersByTime(1000);

    answer();

    expect(state.closed).toBe(1);
  });

  it('closes at once when the renderer is already gone', () => {
    const { requestClose, state } = setup();
    state.contentsDestroyed = true;

    requestClose();

    expect(state.closed).toBe(1);
  });

  it('asks before closing when saving failed, and keeps the window on "no"', async () => {
    const confirmDiscard = vi.fn().mockResolvedValue(false);
    const onKeepOpen = vi.fn();
    const { requestClose, answer, state, sent } = setup({ confirmDiscard, onKeepOpen });
    requestClose();

    answer({ error: 'Platte voll' });
    await vi.waitFor(() => expect(confirmDiscard).toHaveBeenCalledWith('Platte voll'));
    await vi.waitFor(() => expect(onKeepOpen).toHaveBeenCalledOnce());

    expect(state.closed).toBe(0);
    // Der nächste Versuch beginnt von vorn.
    requestClose();
    expect(sent).toHaveLength(2);
  });

  it('closes after a failed save when the user accepts', async () => {
    const { requestClose, answer, state } = setup({ confirmDiscard: async () => true });
    requestClose();

    answer({ error: 'Platte voll' });

    await vi.waitFor(() => expect(state.closed).toBe(1));
  });
});
