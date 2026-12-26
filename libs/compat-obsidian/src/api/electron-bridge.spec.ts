import { REMOTE_CHANNELS } from '@mycel/api-v2';
import { describe, expect, it, vi } from 'vitest';
import { electronBridge, installElectronGlobal } from './electron-bridge';
import { COMPAT_API_VERSION } from './version';

interface Remote {
  app: { getVersion(): string };
  dialog: { showOpenDialog(...args: unknown[]): Promise<unknown> };
  getCurrentWebContents(): { capturePage(area?: object): Promise<unknown> };
  getCurrentWindow(): { isMaximized(): unknown; on(name: string, listener: () => void): unknown };
}

function setup(reply: unknown = { ok: true, value: true }) {
  const ipcRenderer = { sendSync: vi.fn(() => reply), invoke: vi.fn(async () => 'gewählt') };
  const native = { ipcRenderer, webFrame: {} };
  const bridge = electronBridge(native) as typeof native & { remote: Remote };
  return { native, ipcRenderer, bridge };
}

describe('electronBridge', () => {
  it('ergänzt remote und reicht das übrige Modul durch', () => {
    const { native, bridge } = setup();
    expect(bridge.webFrame).toBe(native.webFrame);
    expect(electronBridge(native)).toBe(bridge);
  });

  it('hat alle Namen als eigene Eigenschaften, wie Namensräume gebündelter Plugins sie lesen', () => {
    const { native, bridge } = setup();
    const names = Object.keys(bridge);
    expect(names).toEqual(['ipcRenderer', 'webFrame', 'remote']);
    for (const name of names) expect(Object.getOwnPropertyDescriptor(bridge, name)).toBeDefined();
    expect(bridge.ipcRenderer).toBe(native.ipcRenderer);
  });

  it('fragt das Fenster synchron und nennt die Kompatibilitätsversion', () => {
    const { ipcRenderer, bridge } = setup();
    expect(bridge.remote.getCurrentWindow().isMaximized()).toBe(true);
    expect(ipcRenderer.sendSync).toHaveBeenCalledExactlyOnceWith(REMOTE_CHANNELS.sync, {
      target: 'window',
      method: 'isMaximized',
      args: [],
    });
    expect(bridge.remote.app.getVersion()).toBe(COMPAT_API_VERSION);
  });

  it('wirft, was der Main-Prozess ablehnt', () => {
    const { bridge } = setup({ ok: false, error: 'nicht erlaubt' });
    expect(() => bridge.remote.getCurrentWindow().isMaximized()).toThrow('nicht erlaubt');
  });

  it('lässt das eigene Fenster aus den Argumenten eines Dialogs weg', async () => {
    const { ipcRenderer, bridge } = setup();
    const window = bridge.remote.getCurrentWindow();
    window.on('maximize', () => undefined);
    await expect(bridge.remote.dialog.showOpenDialog(window, { title: 'x' })).resolves.toBe(
      'gewählt',
    );
    expect(ipcRenderer.invoke).toHaveBeenCalledExactlyOnceWith(REMOTE_CHANNELS.call, {
      target: 'asyncDialog',
      method: 'showOpenDialog',
      args: [{ title: 'x' }],
    });
  });

  it('macht aus einem Bildschirmfoto wieder ein Bild von Electron', async () => {
    const png = new Uint8Array([1, 2, 3]);
    const ipcRenderer = { sendSync: vi.fn(), invoke: vi.fn(async () => png) };
    const nativeImage = { createFromBuffer: vi.fn(() => 'Bild') };
    const bridge = electronBridge({ ipcRenderer, nativeImage }) as { remote: Remote };
    const area = { x: 1, y: 2, width: 3, height: 4 };
    await expect(bridge.remote.getCurrentWebContents().capturePage(area)).resolves.toBe('Bild');
    expect(nativeImage.createFromBuffer).toHaveBeenCalledExactlyOnceWith(png);
    expect(ipcRenderer.invoke).toHaveBeenCalledExactlyOnceWith(REMOTE_CHANNELS.call, {
      target: 'asyncWebContents',
      method: 'capturePage',
      args: [area],
    });
  });

  it('lässt ohne ipcRenderer alles, wie es ist', () => {
    const native = {};
    expect(electronBridge(native)).toBe(native);
  });

  it('ergänzt remote auch für window.require und wickelt es nur einmal ein', () => {
    const { native, bridge } = setup();
    const path = { sep: '/' };
    const nativeRequire = (id: string): unknown => (id === 'electron' ? native : path);
    const win: { require: (id: string) => unknown; electron?: unknown } = {
      require: nativeRequire,
    };
    installElectronGlobal(win, nativeRequire);
    expect(win.electron).toBe(bridge);
    expect(win.require('electron')).toBe(bridge);
    expect(win.require('path')).toBe(path);
    const wrapped = win.require;
    installElectronGlobal(win, nativeRequire);
    expect(win.require).toBe(wrapped);
  });
});
