// @vitest-environment jsdom
import { MemoryVaultAdapter, VaultConfig } from '@mycel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Appearance,
  applyDefaultAppearance,
  DARK_ACCENT_CLASS,
  DESIGN_CLASS,
  dropRememberedLook,
  keepLook,
} from './appearance';
import { LOOK_STORAGE_KEY, type RememberedLook } from './remembered-look';

const VAULT = {
  '.obsidian/themes/Mond/theme.css': '.theme-dark { --mond: 1; }',
  '.obsidian/themes/Mond/manifest.json': JSON.stringify({ name: 'Mond' }),
  '.obsidian/themes/Sonne/theme.css': 'body { --sonne: 1; }',
  '.obsidian/snippets/a.css': '.a {}',
  '.obsidian/snippets/b.css': '.b {}',
};

async function started(files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter({ ...VAULT, ...files });
  const config = new VaultConfig(adapter);
  await config.load();
  const appearance = new Appearance({ document, adapter, config });
  await appearance.start();
  return { adapter, config, appearance };
}

function ownStyles(): { kind: string | null; name: string | null; css: string | null }[] {
  return [...document.head.querySelectorAll('style[data-mycel-css]')].map((el) => ({
    kind: el.getAttribute('data-mycel-css'),
    name: el.getAttribute('data-theme') ?? el.getAttribute('data-snippet'),
    css: el.textContent,
  }));
}

let current: Appearance | null = null;

afterEach(() => {
  current?.dispose();
  current = null;
  document.head.replaceChildren();
  document.body.className = '';
  document.body.removeAttribute('style');
  localStorage.clear();
});

describe('Appearance', () => {
  it('applies mode, accent, fonts, theme and snippets from the configuration', async () => {
    const { appearance } = await started({
      '.obsidian/appearance.json': JSON.stringify({
        theme: 'obsidian',
        cssTheme: 'Mond',
        enabledCssSnippets: ['b', 'fehlt'],
        accentColor: '#ff0000',
        baseFontSize: 18,
        textFontFamily: 'Literata, serif',
      }),
    });
    current = appearance;

    expect(document.body.classList.contains('theme-dark')).toBe(true);
    expect(document.body.classList.contains('theme-light')).toBe(false);
    expect(appearance.isDark).toBe(true);
    const { style } = document.body;
    expect(style.getPropertyValue('--accent-h')).toBe('0');
    expect(style.getPropertyValue('--accent-s')).toBe('100%');
    expect(style.getPropertyValue('--accent-l')).toBe('50%');
    expect(style.getPropertyValue('--font-text-size')).toBe('18px');
    expect(style.getPropertyValue('--font-text-override')).toBe('Literata, serif');
    expect(style.getPropertyValue('--font-interface-override')).toBe('');
    expect(ownStyles()).toEqual([
      { kind: 'theme', name: 'Mond', css: '.theme-dark { --mond: 1; }' },
      { kind: 'snippet', name: 'b', css: '.b {}' },
    ]);
    expect(appearance.themes().map((theme) => theme.name)).toEqual(['Mond', 'Sonne']);
    expect(appearance.snippets()).toEqual(['a', 'b']);
  });

  it('zeigt die neue Oberfläche nur mit dem eingebauten Theme', async () => {
    const { appearance } = await started();
    current = appearance;
    const { classList } = document.body;
    expect(classList).not.toContain(DESIGN_CLASS);
    expect(appearance.usesNewDesign).toBe(false);

    await appearance.setDesign('mycel');
    await appearance.whenIdle();
    expect(classList).toContain(DESIGN_CLASS);
    expect(appearance.usesNewDesign).toBe(true);

    // Community-Themes erwarten die klassische Palette.
    await appearance.setTheme('Mond');
    await appearance.whenIdle();
    expect(classList).not.toContain(DESIGN_CLASS);
    expect(appearance.usesNewDesign).toBe(false);

    // Ein fehlendes Theme zählt als eingebautes.
    await appearance.setTheme('Fehlt');
    await appearance.whenIdle();
    expect(classList).toContain(DESIGN_CLASS);

    await appearance.setDesign('classic');
    expect(classList).not.toContain(DESIGN_CLASS);
  });

  it('kennzeichnet eine dunkle eigene Akzentfarbe', async () => {
    const { appearance } = await started();
    current = appearance;
    await appearance.setAccentColor('#1d3a8a');
    expect(document.body.classList).toContain(DARK_ACCENT_CLASS);
    await appearance.setAccentColor('#ffd54a');
    expect(document.body.classList).not.toContain(DARK_ACCENT_CLASS);
  });

  it('überlässt das Dokument der Startseite nur, solange kein Vault offen ist', async () => {
    const { classList } = document.body;
    applyDefaultAppearance(document, true);
    expect(classList).toContain(DESIGN_CLASS);
    expect(classList).toContain('theme-dark');

    // Klassischer Vault: Eine Startseite, die noch steht, stellt nichts mehr um.
    const { appearance } = await started({
      '.obsidian/appearance.json': JSON.stringify({ theme: 'moonstone' }),
    });
    current = appearance;
    applyDefaultAppearance(document, true);
    expect(classList).not.toContain(DESIGN_CLASS);
    expect(classList).toContain('theme-light');

    appearance.dispose();
    applyDefaultAppearance(document, true);
    expect(classList).toContain(DESIGN_CLASS);
  });

  it('follows the system in mode "system"', async () => {
    const listeners: (() => void)[] = [];
    const query = {
      matches: false,
      addEventListener: (_: string, listener: () => void) => listeners.push(listener),
      removeEventListener: vi.fn(),
    };
    const matchMedia = vi.fn(() => query);
    Object.defineProperty(window, 'matchMedia', { value: matchMedia, configurable: true });
    try {
      const { appearance } = await started();
      current = appearance;
      const cssChange = vi.fn();
      appearance.onCssChange(cssChange);

      expect(document.body.classList.contains('theme-light')).toBe(true);
      query.matches = true;
      listeners.forEach((listener) => listener());

      expect(document.body.classList.contains('theme-dark')).toBe(true);
      expect(cssChange).toHaveBeenCalledTimes(1);
      expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    } finally {
      Reflect.deleteProperty(window, 'matchMedia');
    }
  });

  it('switches theme and snippets, keeps snippet order and reports css-change', async () => {
    const { appearance, adapter } = await started();
    current = appearance;

    const cssChange = vi.fn();
    appearance.onCssChange(cssChange);
    await appearance.setTheme('Sonne');
    await appearance.setSnippetEnabled('b', true);
    await appearance.setSnippetEnabled('a', true);
    await appearance.whenIdle();

    expect(ownStyles().map((style) => style.name)).toEqual(['Sonne', 'a', 'b']);
    expect(cssChange).toHaveBeenCalledTimes(3);
    expect(JSON.parse(await adapter.read('.mycel/appearance.json'))).toEqual({
      cssTheme: 'Sonne',
      enabledCssSnippets: ['b', 'a'],
    });

    await appearance.setSnippetEnabled('b', false);
    await appearance.setTheme('');
    await appearance.whenIdle();
    expect(ownStyles()).toEqual([
      { kind: 'theme', name: null, css: '' },
      { kind: 'snippet', name: 'a', css: '.a {}' },
    ]);
  });

  it('keeps its styles after styles added later, such as those of plugins', async () => {
    const { appearance } = await started({
      '.obsidian/appearance.json': JSON.stringify({ enabledCssSnippets: ['a'] }),
    });
    current = appearance;
    const pluginStyle = document.createElement('style');
    document.head.append(pluginStyle);

    await appearance.setAccentColor('#00ff00');
    await appearance.whenIdle();

    expect([...document.head.children].indexOf(pluginStyle)).toBe(0);
    expect(appearance.styleAnchor).toBe(document.head.children[1]);
  });

  it('reloads changed theme and snippet files and configuration from disk', async () => {
    const { appearance, adapter } = await started({
      '.obsidian/appearance.json': JSON.stringify({ cssTheme: 'Mond' }),
    });
    current = appearance;

    await adapter.write('.obsidian/themes/Mond/theme.css', 'body { --neu: 1; }');
    await adapter.write('.obsidian/snippets/c.css', '.c {}');
    await adapter.write(
      '.obsidian/appearance.json',
      JSON.stringify({ cssTheme: 'Mond', enabledCssSnippets: ['c'], theme: 'moonstone' }),
    );
    await appearance.handleChanges([
      { type: 'update', path: '.obsidian/themes/Mond/theme.css' },
      { type: 'create', path: '.obsidian/snippets/c.css' },
      { type: 'update', path: '.obsidian/appearance.json' },
    ]);

    expect(document.body.classList.contains('theme-light')).toBe(true);
    expect(ownStyles()).toEqual([
      { kind: 'theme', name: 'Mond', css: 'body { --neu: 1; }' },
      { kind: 'snippet', name: 'c', css: '.c {}' },
    ]);
  });

  it('ignores a theme that is not installed', async () => {
    const { appearance } = await started({
      '.obsidian/appearance.json': JSON.stringify({ cssTheme: 'Gibtsnicht' }),
    });
    current = appearance;

    expect(ownStyles()).toEqual([{ kind: 'theme', name: null, css: '' }]);
  });

  it('removes everything it added on dispose', async () => {
    const { appearance } = await started({
      '.obsidian/appearance.json': JSON.stringify({
        cssTheme: 'Mond',
        enabledCssSnippets: ['a'],
        accentColor: '#123456',
      }),
    });

    appearance.dispose();

    expect(ownStyles()).toEqual([]);
    expect(document.body.style.getPropertyValue('--accent-h')).toBe('');
    expect(document.body.style.getPropertyValue('--font-text-size')).toBe('');
  });

  it('merkt sich das Aussehen für den nächsten Start, auch über das Schließen hinaus', async () => {
    const { appearance } = await started({
      '.obsidian/appearance.json': JSON.stringify({
        theme: 'system',
        cssTheme: 'Mond',
        enabledCssSnippets: ['a'],
        accentColor: '#1d3a8a',
      }),
    });
    current = appearance;
    const look = () => JSON.parse(localStorage.getItem(LOOK_STORAGE_KEY)!) as RememberedLook;
    expect(look()).toMatchObject({
      mode: 'system',
      light: ['theme-light', DARK_ACCENT_CLASS],
      dark: ['theme-dark', DARK_ACCENT_CLASS],
      css: '.theme-dark { --mond: 1; }\n.a {}',
    });
    expect(look().properties['--accent-h']).toBe(
      document.body.style.getPropertyValue('--accent-h'),
    );

    await appearance.setDesign('mycel');
    await appearance.setColorTheme('mycel:heide');
    await appearance.setMode('dark');
    await appearance.whenIdle();
    appearance.dispose();
    expect(look()).toMatchObject({ mode: 'dark', dark: ['theme-dark', DESIGN_CLASS] });
    expect(look().css).toContain('#55213a');
  });

  it('lässt das gemerkte Aussehen stehen, bis das des Vaults vollständig ist', async () => {
    const remembered = document.createElement('style');
    remembered.setAttribute('data-mycel-look', '');
    document.head.append(remembered);
    document.body.className = 'theme-dark';

    applyDefaultAppearance(document, false);
    expect(document.body.className).toBe('theme-dark');

    const adapter = new MemoryVaultAdapter({
      ...VAULT,
      '.obsidian/appearance.json': JSON.stringify({ cssTheme: 'Mond' }),
    });
    const config = new VaultConfig(adapter);
    await config.load();
    let finishReading: (css: string) => void = () => undefined;
    const css = new Promise<string>((resolve) => (finishReading = resolve));
    const readFile = adapter.read.bind(adapter);
    const read = vi
      .spyOn(adapter, 'read')
      .mockImplementation((path) => (path.endsWith('.css') ? css : readFile(path)));
    current = new Appearance({ document, adapter, config });
    const starting = current.start();
    await vi.waitFor(() => expect(read).toHaveBeenCalledWith('.obsidian/themes/Mond/theme.css'));
    // Bis das CSS gelesen ist, ändern sich auch die Klassen nicht.
    expect(document.body.className).toBe('theme-dark');
    expect(remembered.isConnected).toBe(true);

    finishReading('.theme-dark { --mond: 1; }');
    await starting;
    expect(document.body.className).toBe('theme-light');
    expect(remembered.isConnected).toBe(false);
    expect(ownStyles()).toEqual([
      { kind: 'theme', name: 'Mond', css: '.theme-dark { --mond: 1; }' },
    ]);
  });

  it('vergisst das gemerkte Aussehen, wenn beim Start kein Vault aufgeht', () => {
    const remembered = document.createElement('style');
    remembered.setAttribute('data-mycel-look', '');
    document.head.append(remembered);
    document.body.className = `theme-dark ${DARK_ACCENT_CLASS}`;
    document.body.style.setProperty('--accent-h', '12');
    localStorage.setItem(LOOK_STORAGE_KEY, '{}');

    dropRememberedLook(document);
    expect(remembered.isConnected).toBe(false);
    expect(document.body.className).toBe(`theme-light ${DESIGN_CLASS}`);
    expect(document.body.style.getPropertyValue('--accent-h')).toBe('');
    expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBeNull();
  });

  it('behält beim Wechsel das Aussehen des alten Vaults, bis das des neuen steht', async () => {
    const { appearance } = await started({
      '.obsidian/appearance.json': JSON.stringify({
        theme: 'obsidian',
        cssTheme: 'Mond',
        enabledCssSnippets: ['a'],
        accentColor: '#1d3a8a',
      }),
    });
    const kept = () => document.head.querySelector('style[data-mycel-look]')?.textContent;
    const { className } = document.body;
    const accent = document.body.style.getPropertyValue('--accent-h');
    expect(accent).not.toBe('');

    keepLook(document);
    appearance.dispose();
    applyDefaultAppearance(document, false);
    expect(ownStyles()).toEqual([]);
    expect(kept()).toBe('.theme-dark { --mond: 1; }\n.a {}');
    expect(document.body.className).toBe(className);
    expect(document.body.style.getPropertyValue('--accent-h')).toBe(accent);

    current = (
      await started({ '.obsidian/appearance.json': JSON.stringify({ theme: 'moonstone' }) })
    ).appearance;
    expect(kept()).toBeUndefined();
    expect(document.body.className).toBe('theme-light');
    expect(document.body.style.getPropertyValue('--accent-h')).toBe('');
  });
});
