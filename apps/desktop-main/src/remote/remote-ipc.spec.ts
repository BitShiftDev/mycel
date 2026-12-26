import { REMOTE_CHANNELS, type RemoteCall } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import { registerRemoteIpc, type RemoteEvent, type RemoteSyncEvent } from './remote-ipc';

function setup(resolve: (call: RemoteCall) => object | null) {
  const listeners = new Map<string, Function>();
  registerRemoteIpc({
    ipcMain: {
      on: (channel, listener) => listeners.set(channel, listener),
      handle: (channel, listener) => listeners.set(channel, listener),
    },
    resolve,
  });
  return {
    sync(call: unknown): unknown {
      const event: RemoteSyncEvent = { sender: null, returnValue: undefined };
      listeners.get(REMOTE_CHANNELS.sync)!(event, call);
      return event.returnValue;
    },
    call(call: unknown): unknown {
      const event: RemoteEvent = { sender: null };
      return listeners.get(REMOTE_CHANNELS.call)!(event, call);
    },
  };
}

describe('registerRemoteIpc', () => {
  it('ruft die Methode auf ihrem Objekt auf und antwortet', () => {
    const window = {
      maximized: true,
      isMaximized() {
        return this.maximized;
      },
    };
    const ipc = setup(() => window);
    expect(ipc.sync({ target: 'window', method: 'isMaximized', args: [] })).toEqual({
      ok: true,
      value: true,
    });
  });

  it('antwortet mit Fehlertext, statt den Renderer hängen zu lassen', () => {
    const quit = vi.fn();
    const ipc = setup(() => ({ quit }));
    expect(ipc.sync({ target: 'app', method: 'quit', args: [] })).toMatchObject({ ok: false });
    expect(quit).not.toHaveBeenCalled();
  });

  it('trennt Dialoge, die warten, von denen, die sofort antworten', () => {
    const showOpenDialog = vi.fn(() => 'ok');
    const ipc = setup(() => ({ showOpenDialog }));
    const call = { target: 'asyncDialog', method: 'showOpenDialog', args: [{}] };
    expect(ipc.sync(call)).toMatchObject({ ok: false });
    expect(ipc.call(call)).toBe('ok');
    expect(showOpenDialog).toHaveBeenCalledExactlyOnceWith({});
  });

  it('macht Bildschirmfotos nur, wo der Renderer warten kann', () => {
    const capturePage = vi.fn(() => 'png');
    const ipc = setup(() => ({ capturePage }));
    const area = { x: 0, y: 0, width: 10, height: 10 };
    const call = { target: 'asyncWebContents', method: 'capturePage', args: [area] };
    expect(ipc.sync(call)).toMatchObject({ ok: false });
    expect(ipc.call(call)).toBe('png');
    expect(capturePage).toHaveBeenCalledExactlyOnceWith(area);
  });

  it('übergeht Methoden, die es auf diesem System nicht gibt', () => {
    const ipc = setup(() => ({}));
    const call = { target: 'webContents', method: 'showDefinitionForSelection', args: [] };
    expect(ipc.sync(call)).toEqual({ ok: true, value: undefined });
  });
});
