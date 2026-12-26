import { t } from '@mycel/i18n';
import {
  isAsyncRemoteTarget,
  parseRemoteCall,
  REMOTE_CHANNELS,
  type RemoteCall,
  type RemoteReply,
} from '@mycel/core';

/** Der Teil von `ipcMain`, den die Brücke braucht. */
export interface RemoteIpcMain {
  on(channel: string, listener: (event: RemoteSyncEvent, call: unknown) => void): void;
  handle(channel: string, listener: (event: RemoteEvent, call: unknown) => unknown): void;
}

export interface RemoteEvent {
  readonly sender: unknown;
}

export interface RemoteSyncEvent extends RemoteEvent {
  returnValue: unknown;
}

export interface RemoteIpcOptions {
  readonly ipcMain: RemoteIpcMain;
  /** Das Objekt, auf dem der Aufruf läuft; `null`, etwa ohne Fenster zum Absender. */
  readonly resolve: (call: RemoteCall, sender: unknown) => object | null;
}

/** Führt die Aufrufe aus `window.electron.remote` aus (Bauplan 6.2, Stufe 3). */
export function registerRemoteIpc(options: RemoteIpcOptions): void {
  const run = (value: unknown, sender: unknown, synchronous: boolean): unknown => {
    const call = parseRemoteCall(value);
    if (isAsyncRemoteTarget(call.target) === synchronous) {
      throw new Error(t('errors.wrongChannel', { target: call.target, method: call.method }));
    }
    const target = options.resolve(call, sender) as Record<string, unknown> | null;
    const method = target?.[call.method];
    // Manche Methoden gibt es nur auf einem System, etwa `showDefinitionForSelection` auf macOS.
    if (typeof method !== 'function') return undefined;
    return method.apply(target, [...call.args]) as unknown;
  };

  options.ipcMain.on(REMOTE_CHANNELS.sync, (event, value) => {
    let reply: RemoteReply;
    try {
      reply = { ok: true, value: run(value, event.sender, true) };
    } catch (error) {
      reply = { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
    event.returnValue = reply;
  });
  options.ipcMain.handle(REMOTE_CHANNELS.call, (event, value) => run(value, event.sender, false));
}
