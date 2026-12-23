import { MemoryVaultAdapter, Workbench } from '@mycel/api-v2';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORMAT_COMMANDS } from './format-commands';
import { ToolbarSettingView } from './toolbar-setting-view';
import {
  ALL_ENTRIES,
  DEFAULT_TOOLBAR,
  SEPARATOR,
  SLIM_ENTRIES,
  ToolbarSettingsStore,
} from './toolbar-settings';

let containerEl: HTMLElement;
let store: ToolbarSettingsStore;
let view: ToolbarSettingView;
let workbench: Workbench;

beforeEach(() => {
  containerEl = document.createElement('div');
  document.body.append(containerEl);
  workbench = new Workbench({
    document,
    vault: new MemoryVaultAdapter({}),
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  for (const { id, name, icon } of FORMAT_COMMANDS) {
    workbench.commands.register({ id, name, ...(icon ? { icon } : {}), run: () => undefined });
  }
  workbench.commands.register({ id: 'editor:insert-table', name: 'Tabelle', run: () => undefined });
  store = new ToolbarSettingsStore(null);
  view = new ToolbarSettingView(containerEl, workbench, store);
  view.display();
});

afterEach(() => {
  view.hide();
  document.body.replaceChildren();
});

const rows = () => [...containerEl.querySelectorAll<HTMLElement>('.mycel-toolbar-list > *')];
const names = () => rows().map((row) => row.querySelector('.setting-item-name')?.textContent);
const labelled = (label: string) =>
  containerEl.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const button = (text: string) =>
  [...containerEl.querySelectorAll('button')].find((el) => el.textContent === text)!;
const preview = () =>
  containerEl.querySelector('.mycel-toolbar-preview')!.getAttribute('aria-label') ?? '';
const press = (key: string) =>
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );

describe('Tab „Formatierungsleiste“', () => {
  it('schaltet die Leiste und wählt ihre Position', () => {
    labelled('Leiste anzeigen').click();
    expect(store.settings.isEnabled).toBe(false);
    const select = containerEl.querySelector('select')!;
    select.value = 'bottom';
    select.dispatchEvent(new Event('change'));
    expect(store.settings.position).toBe('bottom');
  });

  it('blendet Knöpfe aus, ohne ihren Platz zu vergessen', () => {
    expect(preview()).toMatch(/^Vorschau: Fett, Kursiv, /);
    labelled('„Fett“ anzeigen').click();
    expect(store.settings.entries[0]).toEqual({ id: 'editor:toggle-bold', isHidden: true });
    expect(preview()).toMatch(/^Vorschau: Kursiv, /);
    expect(names()[0]).toBe('Fett');
    labelled('„Fett“ anzeigen').click();
    expect(store.settings).toEqual(DEFAULT_TOOLBAR);
  });

  it('verschiebt mit den Pfeiltasten und behält den Griff im Fokus', () => {
    labelled('„Fett“ verschieben').focus();
    press('ArrowDown');
    press('ArrowDown');
    expect(names().slice(0, 3)).toEqual(['Kursiv', 'Durchstreichen', 'Fett']);
    expect(document.activeElement).toBe(labelled('„Fett“ verschieben'));
    expect(containerEl.querySelector('[role="status"]')?.textContent).toBe(
      '„Fett“ steht jetzt an Stelle 3 von 17.',
    );
    press('End');
    expect(names().at(-1)).toBe('Fett');
    press('ArrowDown');
    expect(names().at(-1)).toBe('Fett');
  });

  it('verschiebt durch Ziehen; Escape bricht ab', () => {
    rows().forEach((row, index) => {
      row.getBoundingClientRect = () => new DOMRect(0, index * 40, 300, 40);
    });
    const point = (type: string, y: number) =>
      new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 5, clientY: y });
    /** Wie im Browser folgt ein Klick; das Ziehen verschluckt ihn. */
    const release = () => {
      window.dispatchEvent(point('pointerup', 95));
      containerEl.dispatchEvent(point('click', 95));
    };
    labelled('„Fett“ verschieben').dispatchEvent(point('pointerdown', 20));
    window.dispatchEvent(point('pointermove', 95));
    expect(rows()[2]!.classList.contains('mycel-drop-before')).toBe(true);
    press('Escape');
    release();
    expect(names()[0]).toBe('Fett');
    expect(containerEl.querySelector('.mycel-drop-before')).toBeNull();

    labelled('„Fett“ verschieben').dispatchEvent(point('pointerdown', 20));
    window.dispatchEvent(point('pointermove', 95));
    release();
    expect(names().slice(0, 3)).toEqual(['Kursiv', 'Fett', 'Durchstreichen']);
  });

  it('fügt Trenner hinzu und entfernt sie', () => {
    button('Trenner hinzufügen').click();
    expect(store.settings.entries.at(-1)?.id).toBe(SEPARATOR);
    expect(rows().at(-1)!.contains(document.activeElement)).toBe(true);
    labelled('Trenner an Stelle 18 entfernen').click();
    expect(store.settings).toEqual(DEFAULT_TOOLBAR);
  });

  it('übernimmt Vorlagen, setzt zurück und holt das Eigene wieder', () => {
    labelled('„Fett“ verschieben').focus();
    press('ArrowDown');
    const own = store.settings;
    button('Schlank').click();
    expect(store.settings.entries).toEqual(SLIM_ENTRIES);
    const undo = [...document.querySelectorAll<HTMLElement>('.notice button')].at(-1)!;
    undo.click();
    expect(store.settings).toEqual(own);
    expect(names()[0]).toBe('Kursiv');
    store.update({ isEnabled: false, position: 'floating' });
    button('Zurücksetzen').click();
    expect(store.settings).toEqual(DEFAULT_TOOLBAR);
    expect(labelled('Leiste anzeigen').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(button('Zurücksetzen'));
  });

  describe('eigene Knöpfe', () => {
    const dialog = () => document.querySelector<HTMLElement>('.mycel-button-dialog')!;
    const field = (label: string) =>
      [...dialog().querySelectorAll('label')]
        .find((el) => el.firstElementChild?.textContent === label)!
        .querySelector<HTMLInputElement>('input, textarea, select')!;
    const fill = (label: string, value: string) => {
      field(label).value = value;
      field(label).dispatchEvent(new Event('input', { bubbles: true }));
      field(label).dispatchEvent(new Event('change', { bubbles: true }));
    };
    const pick = (icon: string) =>
      dialog().querySelector<HTMLInputElement>(`input[aria-label="${icon}"]`)!.click();
    const submit = () => dialog().querySelector<HTMLElement>('.mod-cta')!.click();
    const closed = () => vi.waitFor(() => expect(dialog()).toBeNull());
    const last = () => store.settings.entries.at(-1)!;
    const undo = () =>
      [...document.querySelectorAll<HTMLElement>('.notice button')].at(-1)!.click();
    const choose = async (query: string) => {
      button('Befehl hinzufügen …').click();
      const input = document.querySelector<HTMLInputElement>('.prompt-input')!;
      input.value = query;
      input.dispatchEvent(new Event('input'));
      await vi.waitFor(() =>
        expect(document.querySelector('.suggestion-title')?.textContent).toContain(query),
      );
      document.querySelector<HTMLElement>('.suggestion-item')!.click();
    };

    beforeEach(() => {
      workbench.commands.register({
        id: 'templates:insert-template',
        name: 'Vorlage einfügen',
        icon: 'file-text',
        run: () => undefined,
      });
      workbench.commands.register({ id: 'plugin:x', name: 'Ohne Icon', run: () => undefined });
    });

    it('legt einen Befehl in die Leiste und entfernt ihn wieder', async () => {
      await choose('Vorlage');
      await vi.waitFor(() =>
        expect(last()).toEqual({
          id: 'templates:insert-template',
          isHidden: false,
          command: { name: 'Vorlage einfügen' },
        }),
      );
      expect(rows().at(-1)!.contains(document.activeElement)).toBe(true);
      expect(preview()).toMatch(/, Vorlage einfügen$/);
      button('Befehl hinzufügen …').click();
      await vi.waitFor(() =>
        expect(document.querySelectorAll('.suggestion-title').length).toBeGreaterThan(0),
      );
      expect(document.querySelector('.prompt')?.textContent).not.toContain('Vorlage einfügen');
      press('Escape');
      document.querySelector<HTMLElement>('.modal-bg')?.click();
      labelled('„Vorlage einfügen“ entfernen').click();
      expect(store.settings).toEqual(DEFAULT_TOOLBAR);
      undo();
      expect(last().id).toBe('templates:insert-template');
    });

    it('fragt nach einem Symbol, wenn der Befehl keins hat, und ändert es', async () => {
      await choose('Ohne Icon');
      await vi.waitFor(() => expect(dialog()).not.toBeNull());
      pick('Glocke');
      submit();
      await vi.waitFor(() => expect(last().command).toEqual({ name: 'Ohne Icon', icon: 'bell' }));
      labelled('„Ohne Icon“ bearbeiten').click();
      pick('Haus');
      submit();
      await vi.waitFor(() => expect(last().command?.icon).toBe('house'));
      expect(document.activeElement).toBe(labelled('„Ohne Icon“ bearbeiten'));
      await closed();
    });

    it('legt Bausteine an, mit Beispielen, und prüft die Angaben', async () => {
      button('Baustein hinzufügen …').click();
      submit();
      expect(dialog().querySelector('[role="alert"]')?.textContent).toMatch(/Namen/);
      fill('Name', 'Taste');
      submit();
      expect(dialog().querySelector('[role="alert"]')?.textContent).toMatch(/vor oder hinter/);
      fill('Text davor', '<kbd>');
      fill('Text danach', '</kbd>');
      expect(dialog().querySelector('pre')?.textContent).toBe('<kbd>markierter Text</kbd>');
      submit();
      await vi.waitFor(() =>
        expect(last().snippet).toEqual({
          name: 'Taste',
          icon: 'star',
          before: '<kbd>',
          after: '</kbd>',
        }),
      );
      const { id } = last();
      labelled('„Taste“ bearbeiten').click();
      fill('Name', 'Tasten');
      submit();
      await vi.waitFor(() => expect(names().at(-1)).toBe('Tasten'));
      expect(last().id).toBe(id);

      button('Baustein hinzufügen …').click();
      fill('Beginnen mit', 'callout');
      submit();
      await vi.waitFor(() =>
        expect(last().snippet).toEqual({
          name: 'Hinweiskasten',
          icon: 'info',
          before: '> [!note] Hinweis\n> ',
          after: '',
        }),
      );
    });

    it('bricht mit Escape ab, ohne etwas anzulegen', async () => {
      button('Baustein hinzufügen …').click();
      fill('Name', 'Taste');
      dialog().parentElement!.querySelector<HTMLElement>('.modal-bg')!.click();
      await closed();
      expect(store.settings).toEqual(DEFAULT_TOOLBAR);
    });

    it('verliert sie nicht durch Vorlagen und Zurücksetzen', async () => {
      await choose('Vorlage');
      await vi.waitFor(() => expect(last().command).toBeDefined());
      const own = last();
      button('Schlank').click();
      expect(store.settings.entries).toEqual([...SLIM_ENTRIES, own]);
      labelled('„Vorlage einfügen“ anzeigen').click();
      expect(last()).toEqual({ ...own, isHidden: true });
      labelled('„Vorlage einfügen“ anzeigen').click();
      button('Zurücksetzen').click();
      expect(store.settings.entries).toEqual([...ALL_ENTRIES, { ...own, isHidden: true }]);
    });

    it('sagt, wenn es den Befehl in diesem Vault nicht gibt', () => {
      const entry = { id: 'fehlt:x', isHidden: false, command: { name: 'Fehlt' } };
      store.update({ entries: [...ALL_ENTRIES, entry] });
      view.display();
      expect(names().at(-1)).toBe('Fehlt');
      expect(rows().at(-1)!.textContent).toContain('gibt es den Befehl gerade nicht');
      expect(preview()).not.toContain('Fehlt');
    });
  });

  it('sagt, wenn kein Knopf übrig ist', () => {
    store.update({ entries: store.settings.entries.map(({ id }) => ({ id, isHidden: true })) });
    view.display();
    expect(containerEl.querySelector('.mycel-toolbar-preview')?.textContent).toMatch(/^Kein Knopf/);
  });
});
