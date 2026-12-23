// @vitest-environment jsdom
import { MemoryVaultAdapter, VaultConfig } from '@mycel/core';
import { afterEach, describe, expect, it } from 'vitest';
import { MASCOT_HIDDEN_CLASS, MascotSetting } from '../mascot/mascot';
import { Appearance } from './appearance';
import { AppearanceSettingTab } from './appearance-tab';
import { PRESET_THEMES } from './preset-themes';

async function setup(
  showColorRoles: (() => void) | null = null,
  mascot: MascotSetting | null = null,
) {
  const adapter = new MemoryVaultAdapter({
    '.obsidian/themes/Mond/theme.css': '',
    '.obsidian/snippets/breit.css': '.markdown-preview-view { max-width: none; }',
    '.obsidian/appearance.json': JSON.stringify({ cssTheme: 'Fehlt' }),
  });
  const config = new VaultConfig(adapter);
  await config.load();
  const appearance = new Appearance({ document, adapter, config });
  await appearance.start();
  const tab = new AppearanceSettingTab(
    document.createElement('div'),
    appearance,
    showColorRoles,
    mascot,
  );
  document.body.append(tab.containerEl);
  tab.display();
  return { adapter, appearance, tab };
}

function control<T extends HTMLElement>(tab: AppearanceSettingTab, key: string): T {
  const el = tab.containerEl.querySelector<T>(`[data-setting="${key}"]`);
  if (!el) throw new Error(`Bedienelement ${key} fehlt.`);
  return el;
}

let cleanup: (() => void) | null = null;

afterEach(() => {
  cleanup?.();
  cleanup = null;
  document.head.replaceChildren();
  document.body.replaceChildren();
  document.body.className = '';
  document.body.removeAttribute('style');
});

describe('AppearanceSettingTab', () => {
  it('switches Myko on and off at once and keeps the choice in the profile', async () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    };
    const { appearance, tab } = await setup(null, new MascotSetting(document, storage));
    cleanup = () => appearance.dispose();

    expect(control(tab, 'mascot').getAttribute('aria-checked')).toBe('true');
    control(tab, 'mascot').click();
    expect(document.body.classList).toContain(MASCOT_HIDDEN_CLASS);
    expect(values.get('mycel.mascot')).toBe('off');
    control(tab, 'mascot').click();
    expect(document.body.classList).not.toContain(MASCOT_HIDDEN_CLASS);
  });

  it('leaves out the Myko row without a setting', async () => {
    const { appearance, tab } = await setup();
    cleanup = () => appearance.dispose();
    expect(tab.containerEl.querySelector('[data-setting="mascot"]')).toBeNull();
  });

  it('shows themes, a missing chosen theme and the snippets', async () => {
    const { appearance, tab } = await setup();
    cleanup = () => appearance.dispose();

    const themeEl = control<HTMLSelectElement>(tab, 'theme');
    expect([...themeEl.options].map((option) => option.textContent)).toEqual([
      'Eingebaut',
      ...PRESET_THEMES.map((theme) => theme.name),
      'Mond',
      'Fehlt (fehlt)',
    ]);
    expect(themeEl.value).toBe('Fehlt');
    expect(control(tab, 'snippet:breit').getAttribute('aria-checked')).toBe('false');
    expect(tab.containerEl.querySelectorAll('.setting-item').length).toBeGreaterThan(5);
  });

  it('changes the appearance and redraws itself', async () => {
    const { adapter, appearance, tab } = await setup();
    cleanup = () => appearance.dispose();

    const modeEl = control<HTMLSelectElement>(tab, 'mode');
    modeEl.value = 'dark';
    modeEl.dispatchEvent(new Event('change'));
    control(tab, 'snippet:breit').click();
    await appearance.whenIdle();

    expect(document.body.classList.contains('theme-dark')).toBe(true);
    expect(control(tab, 'snippet:breit').getAttribute('aria-checked')).toBe('true');
    expect(control<HTMLSelectElement>(tab, 'mode').value).toBe('dark');
    expect(JSON.parse(await adapter.read('.mycel/appearance.json'))).toEqual({
      theme: 'obsidian',
      enabledCssSnippets: ['breit'],
    });
  });

  it('schaltet die Oberfläche um und nennt ein Theme, das sie überdeckt', async () => {
    const { appearance, tab } = await setup();
    cleanup = () => appearance.dispose();

    const designEl = control<HTMLSelectElement>(tab, 'design');
    expect(designEl.value).toBe('classic');
    designEl.value = 'mycel';
    designEl.dispatchEvent(new Event('change'));
    await appearance.whenIdle();

    expect(appearance.settings.design).toBe('mycel');
    expect(tab.containerEl.textContent).toContain('kommen gerade vom gewählten Theme');
  });

  it('stops redrawing when hidden', async () => {
    const { appearance, tab } = await setup();
    cleanup = () => appearance.dispose();

    tab.hide();
    await appearance.setMode('dark');
    await appearance.whenIdle();

    expect(tab.containerEl.childElementCount).toBe(0);
  });

  it('opens the colour role preview from its own row, and has no row without a handler', async () => {
    let opened = 0;
    const { appearance, tab } = await setup(() => (opened += 1));
    cleanup = () => appearance.dispose();

    const button = [...tab.containerEl.querySelectorAll('button')].find(
      (el) => el.textContent === 'Anzeigen',
    );
    button?.click();
    expect(opened).toBe(1);

    tab.hide();
    const plain = new AppearanceSettingTab(document.createElement('div'), appearance);
    plain.display();
    expect(plain.containerEl.textContent).not.toContain('Farbrollen');
  });
});
