import { TITLE_BAR_HEIGHT, WINDOW_CHANNELS, type TitleBarColors } from '@mycel/core';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi, type Mock } from 'vitest';
import {
  chromeWindowOptions,
  registerWindowChromeIpc,
  TitleBarTheme,
  type OverlayWindow,
  type WindowChromeIpcMain,
} from './window-chrome';
import { WindowColorsFile } from './window-colors-file';

const colors = { color: '#111111', symbolColor: '#eeeeee' };

type FakeWindow = OverlayWindow & { setTitleBarOverlay: Mock<OverlayWindow['setTitleBarOverlay']> };

function fakeWindow(destroyed = false): FakeWindow {
  return { isDestroyed: () => destroyed, setTitleBarOverlay: vi.fn() };
}

describe('chromeWindowOptions', () => {
  it('legt unter Linux und Windows die Fensterknöpfe als Überlagerung in die Kopfzeile', () => {
    for (const platform of ['linux', 'win32'] as const) {
      expect(chromeWindowOptions(platform, colors)).toEqual({
        backgroundColor: colors.color,
        titleBarStyle: 'hidden',
        titleBarOverlay: { ...colors, height: TITLE_BAR_HEIGHT },
      });
    }
  });

  it('behält unter macOS die Ampelknöpfe, mittig in der Kopfzeile', () => {
    const options = chromeWindowOptions('darwin', colors);
    expect(options.titleBarStyle).toBe('hidden');
    expect(options.titleBarOverlay).toBeUndefined();
    expect(options.trafficLightPosition).toEqual({ x: 14, y: 12 });
  });
});

describe('TitleBarTheme', () => {
  it('setzt neue Farben auf alle offenen Fenster', () => {
    const [a, b] = [fakeWindow(), fakeWindow()];
    const theme = new TitleBarTheme(colors, () => [a, b], 'linux');
    const next = { color: '#ffffff', symbolColor: '#000000' };
    theme.set(next);
    expect(theme.colors).toEqual(next);
    for (const window of [a, b]) {
      expect(window.setTitleBarOverlay).toHaveBeenCalledWith({
        ...next,
        height: TITLE_BAR_HEIGHT,
      });
    }
  });

  it('überspringt zerstörte Fenster und verträgt Fenster ohne Überlagerung', () => {
    const gone = fakeWindow(true);
    const broken = fakeWindow();
    broken.setTitleBarOverlay.mockImplementation(() => {
      throw new Error('keine Überlagerung');
    });
    const ok = fakeWindow();
    new TitleBarTheme(colors, () => [gone, broken, ok], 'win32').set(colors);
    expect(gone.setTitleBarOverlay).not.toHaveBeenCalled();
    expect(ok.setTitleBarOverlay).toHaveBeenCalledOnce();
  });

  it('merkt sich die Farben unter macOS, setzt aber nichts', () => {
    const window = fakeWindow();
    const theme = new TitleBarTheme(colors, () => [window], 'darwin');
    theme.set({ color: '#ffffff', symbolColor: '#000000' });
    expect(theme.colors.color).toBe('#ffffff');
    expect(window.setTitleBarOverlay).not.toHaveBeenCalled();
  });
});

describe('WindowColorsFile', () => {
  it('beginnt beim nächsten Start mit den zuletzt gemeldeten Farben', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'mycel-window-colors-'));
    try {
      const filePath = path.join(folder, 'window-colors.json');
      const file = new WindowColorsFile(filePath);
      expect(await file.load()).toBeNull();

      const save = vi.fn((next: TitleBarColors) => void file.save(next));
      const theme = new TitleBarTheme(colors, () => [], 'linux', save);
      const next = { color: '#ffffff', symbolColor: '#000000' };
      theme.set(colors);
      theme.set(next);
      theme.set({ ...next });
      expect(save).toHaveBeenCalledExactlyOnceWith(next);
      await vi.waitFor(async () =>
        expect(await new WindowColorsFile(filePath).load()).toEqual(next),
      );

      await writeFile(filePath, '{"color": "rot"');
      expect(await file.load()).toBeNull();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});

describe('registerWindowChromeIpc', () => {
  function register() {
    let listener: ((event: unknown, ...args: unknown[]) => unknown) | undefined;
    const ipcMain: WindowChromeIpcMain = {
      handle: (channel, handler) => {
        expect(channel).toBe(WINDOW_CHANNELS.titleBarColors);
        listener = handler;
      },
    };
    const window = fakeWindow();
    const theme = new TitleBarTheme(colors, () => [window], 'linux');
    registerWindowChromeIpc({ ipcMain, theme });
    return { send: (value: unknown) => listener!({}, value), theme, window };
  }

  it('übernimmt gültige Farben', () => {
    const { send, theme, window } = register();
    send({ color: '#abcdef', symbolColor: '#123456' });
    expect(theme.colors).toEqual({ color: '#abcdef', symbolColor: '#123456' });
    expect(window.setTitleBarOverlay).toHaveBeenCalledOnce();
  });

  it('ignoriert ungültige Meldungen', () => {
    const { send, theme, window } = register();
    send({ color: 'red', symbolColor: '#123456' });
    send(42);
    expect(theme.colors).toEqual(colors);
    expect(window.setTitleBarOverlay).not.toHaveBeenCalled();
  });
});
