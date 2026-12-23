// @vitest-environment jsdom
import { MemoryVaultAdapter, VaultConfig } from '@mycel/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Appearance, LIGHT_NAV_CLASS } from './appearance';
import { AppearanceSettingTab } from './appearance-tab';
import { PRESET_THEMES } from './preset-themes';

const THEMES = '.mycel/color-themes.json';

let appearance: Appearance;
let adapter: MemoryVaultAdapter;
let tab: AppearanceSettingTab;
let undo: { message: string; run: () => Promise<void> } | null;

async function setup(files: Record<string, string> = {}) {
  adapter = new MemoryVaultAdapter({
    '.obsidian/themes/Mond/theme.css': 'body { --mond: 1; }',
    '.obsidian/appearance.json': JSON.stringify({ theme: 'moonstone', accentColor: '#ff0000' }),
    ...files,
  });
  const config = new VaultConfig(adapter);
  await config.load();
  appearance = new Appearance({ document, adapter, config });
  await appearance.start();
  undo = null;
  tab = new AppearanceSettingTab(
    document.createElement('div'),
    appearance,
    null,
    null,
    (message, run) => {
      undo = { message, run };
    },
  );
  document.body.append(tab.containerEl);
  tab.display();
}

/** Aktionen im Tab laufen über Datei und CSS; danach steht alles. */
async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  await appearance.whenIdle();
  await new Promise((resolve) => setTimeout(resolve));
}

function button(label: string): HTMLButtonElement {
  const found = [...tab.containerEl.querySelectorAll('button')].find(
    (el) => (el.getAttribute('aria-label') ?? el.textContent) === label,
  );
  if (!found) throw new Error(`Knopf „${label}“ fehlt.`);
  return found;
}

const input = (label: string) =>
  tab.containerEl.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;

function enter(label: string, value: string, event = 'change') {
  input(label).value = value;
  input(label).dispatchEvent(new Event(event));
}

const themeCss = () => document.head.querySelector('[data-mycel-css="theme"]')!.textContent ?? '';
const saved = async () => JSON.parse(await adapter.read(THEMES)).themes;

beforeEach(() => {
  // jsdom hat keine Zeichenfläche und meldet das sonst als Fehler.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  tab.hide();
  appearance.dispose();
  vi.restoreAllMocks();
  document.head.replaceChildren();
  document.body.replaceChildren();
  document.body.className = '';
  document.body.removeAttribute('style');
});

describe('Eigene Farbthemes in den Einstellungen', () => {
  it('legt ein Theme an, färbt die App und speichert', async () => {
    await setup();
    button('Neues Farbtheme').click();
    await settle();
    expect(document.activeElement).toBe(input('Name des Themes'));

    enter('Name des Themes', 'Meer');
    enter('Hintergrund', '#eef6ff');
    enter('Akzent als Farbcode', '036');
    await settle();

    expect(themeCss()).toContain('--color-base-00: #eef6ff;');
    // Der Akzent des Themes gilt, nicht die früher eingestellte Akzentfarbe.
    expect(themeCss()).toContain('--accent-h: 210;');
    expect(document.body.style.getPropertyValue('--accent-h')).toBe('');
    expect(await saved()).toMatchObject([
      { name: 'Meer', light: { background: '#eef6ff', accent: '#003366' }, dark: {} },
    ]);

    button('Zurück zur Darstellung').click();
    expect(tab.containerEl.textContent).toContain('Kommt vom Farbtheme „Meer“');
    expect(tab.containerEl.querySelector<HTMLSelectElement>('[data-setting="theme"]')!.value).toBe(
      `mycel/${appearance.colorTheme!.id}`,
    );
  });

  it('zeigt die Farbe beim Ziehen sofort und speichert erst danach', async () => {
    await setup();
    button('Neues Farbtheme').click();
    await settle();

    enter('Text', '#123456', 'input');
    expect(themeCss()).toContain('--color-base-100: #123456;');
    expect((await saved())[0].light).toEqual({});

    // Abgebrochen: Beim Verlassen gilt wieder der gespeicherte Stand.
    button('Zurück zur Darstellung').click();
    expect(themeCss()).toBe('');
  });

  it('bearbeitet Dunkel, ohne das Farbschema umzustellen', async () => {
    await setup();
    button('Neues Farbtheme').click();
    await settle();
    button('Dunkel').click();
    expect(document.body.classList).toContain('theme-dark');
    enter('Hintergrund der Navigation', '#ffffff');
    await settle();

    expect((await saved())[0]).toMatchObject({ light: {}, dark: { navBackground: '#ffffff' } });
    expect(document.body.classList).toContain(LIGHT_NAV_CLASS);

    tab.hide();
    expect(document.body.classList).toContain('theme-light');
    expect(document.body.classList).not.toContain(LIGHT_NAV_CLASS);
    expect(appearance.settings.mode).toBe('light');
  });

  it('setzt eine Farbe zurück und lehnt Unlesbares ab', async () => {
    await setup();
    button('Neues Farbtheme').click();
    await settle();
    expect(button('Rot zurücksetzen').hidden).toBe(true);
    enter('Rot als Farbcode', '#aa0000');
    await settle();
    expect(button('Rot zurücksetzen').hidden).toBe(false);

    enter('Rot als Farbcode', 'rot');
    expect(input('Rot als Farbcode').value).toBe('#aa0000');

    button('Rot zurücksetzen').click();
    await settle();
    expect((await saved())[0].light).toEqual({});
    expect(document.activeElement).toBe(input('Rot'));
  });

  it('warnt bei zu wenig Kontrast', async () => {
    await setup();
    button('Neues Farbtheme').click();
    await settle();
    enter('Hintergrund', '#ffffff');
    enter('Text', '#cccccc');
    await settle();
    const warning = input('Text')
      .closest('.setting-item')!
      .querySelector<HTMLElement>('.mycel-color-theme-warning')!;
    expect(warning.hidden).toBe(false);
    expect(warning.textContent).toContain('1,6 zu 1');

    enter('Text', '#222222');
    await settle();
    expect(warning.hidden).toBe(true);
  });

  it('dupliziert, wechselt zum Community-Theme und zurück', async () => {
    const theme = { id: 'a', name: 'Bucht', light: { text: '#112233' }, dark: {} };
    await setup({ [THEMES]: JSON.stringify({ themes: [theme] }) });
    button('Farbtheme Bucht duplizieren').click();
    await settle();
    expect((await saved()).map((entry: { name: string }) => entry.name)).toEqual([
      'Bucht',
      'Bucht (Kopie)',
    ]);
    expect(themeCss()).toContain('--color-base-100: #112233;');

    await appearance.setTheme('Mond');
    await settle();
    expect(themeCss()).toBe('body { --mond: 1; }');
    expect(appearance.colorTheme).toBeNull();

    button('Farbtheme Bucht verwenden').click();
    await settle();
    expect(appearance.colorTheme?.id).toBe('a');
    expect(appearance.settings.cssTheme).toBe('');
  });

  it('verwendet ein mitgeliefertes Theme und passt es als Kopie an', async () => {
    await setup();
    button('Farbtheme Meer verwenden').click();
    await settle();
    expect(appearance.colorTheme?.id).toBe('mycel:meer');
    expect(themeCss()).toContain('body.theme-dark');
    expect(tab.containerEl.textContent).toContain('Mit „Anpassen“ änderst du sie in einer Kopie');

    button('Farbtheme Meer anpassen').click();
    await settle();
    enter('Text', '#101010');
    await settle();
    const [copy] = await saved();
    expect(copy).toMatchObject({ name: 'Meer (Kopie)', light: { text: '#101010' } });
    expect(copy).not.toHaveProperty('desc');
    expect(PRESET_THEMES[0]!.light.text).not.toBe('#101010');
  });

  it('löscht ein Theme und stellt es samt Auswahl wieder her', async () => {
    const theme = { id: 'a', name: 'Bucht', light: { text: '#112233' }, dark: {} };
    await setup({
      [THEMES]: JSON.stringify({ themes: [theme, { ...theme, id: 'b', name: 'Wald' }] }),
      '.mycel/appearance.json': JSON.stringify({ mycelColorTheme: 'a' }),
    });
    expect(themeCss()).toContain('#112233');
    button('Farbtheme Bucht löschen').click();
    await settle();
    expect(themeCss()).toBe('');
    expect(undo?.message).toBe('Farbtheme „Bucht“ gelöscht.');

    await undo!.run();
    await settle();
    expect(appearance.colorThemes().map(({ id }) => id)).toEqual(['a', 'b']);
    expect(appearance.colorTheme?.id).toBe('a');
  });
});
