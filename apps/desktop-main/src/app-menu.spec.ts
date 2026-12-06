import { describe, expect, it, vi } from 'vitest';
import {
  applicationMenuTemplate,
  runShortcut,
  shortcutFor,
  type ShortcutInput,
  type ShortcutTarget,
} from './app-menu';

const key = (key: string, extra: Partial<ShortcutInput> = {}): ShortcutInput => ({
  type: 'keyDown',
  key,
  control: false,
  alt: false,
  meta: false,
  shift: false,
  ...extra,
});

describe('applicationMenuTemplate', () => {
  it('gibt es nur unter macOS', () => {
    expect(applicationMenuTemplate('linux', 'Mycel')).toBeNull();
    expect(applicationMenuTemplate('win32', 'Mycel')).toBeNull();
    expect(applicationMenuTemplate('darwin', 'Mycel')).not.toBeNull();
  });

  it('ist auf Deutsch und enthält Beenden sowie die Bearbeiten-Befehle', () => {
    const template = applicationMenuTemplate('darwin', 'Mycel')!;
    expect(template.map((menu) => menu.label)).toEqual([
      'Mycel',
      'Bearbeiten',
      'Darstellung',
      'Fenster',
    ]);
    const roles = template.flatMap((menu) => menu.submenu ?? []).map((item) => item.role);
    expect(roles).toEqual(expect.arrayContaining(['quit', 'copy', 'paste', 'undo', 'selectAll']));
    const labels = template.flatMap((menu) => menu.submenu ?? []).map((item) => item.label);
    expect(labels).toContain('Mycel beenden');
  });
});

describe('shortcutFor', () => {
  it('erkennt Zoom mit Strg', () => {
    expect(shortcutFor(key('=', { control: true }), 'linux')).toBe('zoom-in');
    expect(shortcutFor(key('+', { control: true, shift: true }), 'win32')).toBe('zoom-in');
    expect(shortcutFor(key('-', { control: true }), 'linux')).toBe('zoom-out');
    expect(shortcutFor(key('0', { control: true }), 'linux')).toBe('zoom-reset');
  });

  it('erkennt die Entwicklerwerkzeuge', () => {
    expect(shortcutFor(key('F12'), 'linux')).toBe('dev-tools');
    expect(shortcutFor(key('I', { control: true, shift: true }), 'win32')).toBe('dev-tools');
  });

  it('lässt alles andere durch', () => {
    expect(shortcutFor(key('='), 'linux')).toBeNull();
    expect(shortcutFor(key('0', { control: true, alt: true }), 'linux')).toBeNull();
    expect(shortcutFor(key('=', { control: true, type: 'keyUp' }), 'linux')).toBeNull();
    expect(shortcutFor(key('i', { control: true }), 'linux')).toBeNull();
  });

  it('überlässt macOS dem Menü', () => {
    expect(shortcutFor(key('=', { control: true }), 'darwin')).toBeNull();
    expect(shortcutFor(key('F12'), 'darwin')).toBeNull();
  });
});

describe('runShortcut', () => {
  function target(
    level = 0,
  ): ShortcutTarget & { level: number; toggleDevTools: ReturnType<typeof vi.fn> } {
    const result = {
      level,
      getZoomLevel: () => result.level,
      setZoomLevel: (next: number) => void (result.level = next),
      toggleDevTools: vi.fn(),
    };
    return result;
  }

  it('zoomt in Schritten und setzt auf Originalgröße zurück', () => {
    const t = target();
    runShortcut('zoom-in', t);
    runShortcut('zoom-in', t);
    expect(t.level).toBe(1);
    runShortcut('zoom-out', t);
    expect(t.level).toBe(0.5);
    runShortcut('zoom-reset', t);
    expect(t.level).toBe(0);
  });

  it('begrenzt den Zoom', () => {
    const t = target(5);
    runShortcut('zoom-in', t);
    expect(t.level).toBe(5);
    const u = target(-3);
    runShortcut('zoom-out', u);
    expect(u.level).toBe(-3);
  });

  it('schaltet die Entwicklerwerkzeuge um', () => {
    const t = target();
    runShortcut('dev-tools', t);
    expect(t.toggleDevTools).toHaveBeenCalledOnce();
  });
});
