import { MemoryVaultAdapter, Workbench } from '@mycel/api-v2';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FORMAT_COMMANDS } from './format-commands';
import { ToolbarSettingView } from './toolbar-setting-view';
import { DEFAULT_TOOLBAR, SEPARATOR, SLIM_ENTRIES, ToolbarSettingsStore } from './toolbar-settings';

let containerEl: HTMLElement;
let store: ToolbarSettingsStore;
let view: ToolbarSettingView;

beforeEach(() => {
  containerEl = document.createElement('div');
  document.body.append(containerEl);
  const workbench = new Workbench({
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

  it('sagt, wenn kein Knopf übrig ist', () => {
    store.update({ entries: store.settings.entries.map(({ id }) => ({ id, isHidden: true })) });
    view.display();
    expect(containerEl.querySelector('.mycel-toolbar-preview')?.textContent).toMatch(/^Kein Knopf/);
  });
});
