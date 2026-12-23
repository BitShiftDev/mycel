// @vitest-environment jsdom
import { history, undo } from '@codemirror/commands';
import { forceParsing } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { mycelMarkdownLanguage, setSpellcheck, spellcheck } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { IconRegistry } from '../icons/icon-registry';
import { insertTable, tableEditor } from './table-editor';

const TABLE = ['| Name | Ort |', '| ---- | --- |', '| Ada  | Wien |'].join('\n');
const DOC = `Text davor\n\n${TABLE}\n\nText danach`;

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

const views: EditorView[] = [];

function open(doc = DOC, anchor = 0, icons?: IconRegistry): EditorView {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: { anchor: Math.min(anchor, doc.length) },
      extensions: [history(), mycelMarkdownLanguage(), tableEditor(icons)],
    }),
  });
  forceParsing(view, view.state.doc.length, 1000);
  view.dispatch({});
  views.push(view);
  return view;
}

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  document.body.replaceChildren();
});

function widget(view: EditorView): HTMLElement {
  const el = view.dom.querySelector<HTMLElement>('.cm-table-widget');
  if (!el) throw new Error('Kein Tabellen-Widget');
  return el;
}

function click(el: Element | null, init: MouseEventInit = {}): void {
  if (!el) throw new Error('Element fehlt');
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
}

function handle(view: EditorView, kind: 'row' | 'column', index: number): HTMLElement {
  const el = widget(view).querySelector<HTMLElement>(
    `[data-kind="${kind}"][data-index="${index}"]`,
  );
  if (!el) throw new Error('Griff fehlt');
  return el;
}

function input(view: EditorView, row: number, column: number): HTMLTextAreaElement {
  const el = widget(view).querySelector<HTMLTextAreaElement>(
    `textarea[data-row="${row}"][data-column="${column}"]`,
  );
  if (!el) throw new Error('Zelle fehlt');
  return el;
}

/** Klick in eine Zelle: Sie wechselt in den Bearbeiten-Modus und bekommt den Fokus. */
function enter(view: EditorView, row: number, column: number): HTMLTextAreaElement {
  click(input(view, row, column).closest('.table-cell'));
  return input(view, row, column);
}

function type(el: HTMLTextAreaElement, text: string): void {
  el.value = text;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function key(el: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(event);
  return event;
}

function tableText(view: EditorView): string {
  return view.state.doc.toString().split('\n\n')[1] ?? '';
}

function menuItems(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('body > .menu > .menu-item')];
}

function menuTitles(): string[] {
  return menuItems().map((item) => item.textContent);
}

function item(label: string): HTMLElement {
  const found = menuItems().find((candidate) => candidate.textContent === label);
  if (!found) throw new Error(`„${label}“ fehlt im Menü: ${menuTitles().join(', ')}`);
  return found;
}

function notice(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.notice');
}

function press(el: Element): void {
  el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
}

function selectedCount(view: EditorView): number {
  return widget(view).querySelectorAll('.table-cell.is-selected').length;
}

/** Text der ersten Spalte ohne Kopf. */
function firstColumn(view: EditorView): string[] {
  return [...widget(view).querySelectorAll('tbody tr')].map(
    (tr) => tr.querySelector<HTMLTextAreaElement>('textarea')!.value,
  );
}

const ROWS = `Text\n\n${['| a |', '| - |', '| 1 |', '| 2 |', '| 3 |'].join('\n')}\n\nEnde`;

describe('Tabellen-Widget', () => {
  it('ersetzt die Tabelle, solange der Cursor außerhalb steht', () => {
    const view = open();
    expect(view.dom.querySelectorAll('.cm-table-widget')).toHaveLength(1);
    expect(input(view, 0, 0).value).toBe('Name');
    expect(input(view, 1, 1).value).toBe('Wien');
    expect(view.dom.textContent).not.toContain('| ----');
  });

  it('zeigt den Quelltext, sobald die Auswahl die Tabelle berührt', () => {
    const view = open(DOC, DOC.indexOf('Ada'));
    expect(view.dom.querySelector('.cm-table-widget')).toBeNull();
    view.dispatch({ selection: { anchor: 0 } });
    expect(view.dom.querySelector('.cm-table-widget')).not.toBeNull();
  });

  it('wechselt über den Knopf „Quelltext“ in den Text', () => {
    const view = open();
    click(widget(view).querySelector('.table-source-btn'));
    expect(view.dom.querySelector('.cm-table-widget')).toBeNull();
    expect(view.state.selection.main.head).toBe(DOC.indexOf('| Name'));
  });

  it('schreibt Eingaben in eine Zelle in den Text und fasst sie für Rückgängig zusammen', () => {
    const view = open();
    const cell = enter(view, 1, 1);
    expect(document.activeElement).toBe(cell);
    type(cell, 'W');
    type(cell, 'Wi');
    type(cell, 'Wien Mitte');
    expect(tableText(view)).toContain('| Ada  | Wien Mitte |');
    // Das Widget bleibt dasselbe Element, der Fokus in der Zelle bleibt.
    expect(input(view, 1, 1)).toBe(cell);
    expect(document.activeElement).toBe(cell);
    undo(view);
    expect(tableText(view)).toBe(TABLE);
  });

  it('maskiert senkrechte Striche und macht aus Zeilenumbrüchen Leerzeichen', () => {
    const view = open();
    type(input(view, 1, 0), 'a|b\nc');
    expect(tableText(view)).toContain('a\\|b c');
  });
});

describe('Markieren und Löschen', () => {
  it('markiert eine Spalte per Klick auf den Griff und löscht sie', () => {
    const view = open();
    click(handle(view, 'column', 1));
    expect(selectedCount(view)).toBe(2);
    click(item('Löschen'));
    expect(tableText(view)).toBe(['| Name |', '| ---- |', '| Ada  |'].join('\n'));
    // Rückgängig statt Rückfrage: ein Hinweis bietet es an.
    expect(notice()?.textContent).toContain('1 Spalte gelöscht');
    click(notice()!.querySelector('.notice-action'));
    expect(tableText(view)).toBe(TABLE);
    expect(notice()).toBeNull();
  });

  it('markiert einen Bereich mit Umschalt und einzelne Zeilen mit Strg', () => {
    const view = open(`${['| a |', '| - |', '| 1 |', '| 2 |', '| 3 |'].join('\n')}\n`, 999);
    click(handle(view, 'row', 1));
    click(handle(view, 'row', 3), { shiftKey: true });
    expect(widget(view).querySelectorAll('td.is-selected')).toHaveLength(3);
    click(handle(view, 'row', 2), { ctrlKey: true });
    expect(widget(view).querySelectorAll('td.is-selected')).toHaveLength(2);
  });

  it('löscht markierte Zeilen mit der Entf-Taste, aber nie die Kopfzeile', () => {
    const view = open();
    click(handle(view, 'row', 1));
    key(handle(view, 'row', 1), { key: 'Delete' });
    expect(tableText(view)).toBe(['| Name | Ort |', '| ---- | --- |'].join('\n'));
    expect(widget(view).querySelectorAll('tbody tr')).toHaveLength(0);
    expect(widget(view).querySelector('.table-row-handle')).toBeNull();
  });

  it('entfernt die ganze Tabelle, wenn alle Spalten markiert sind', () => {
    const view = open();
    click(widget(view).querySelector('.table-corner-handle'));
    expect(selectedCount(view)).toBe(4);
    click(item('Tabelle löschen'));
    expect(view.state.doc.toString()).toBe('Text davor\n\nText danach');
    expect(notice()?.textContent).toContain('Tabelle gelöscht');
    undo(view);
    expect(view.state.doc.toString()).toBe(DOC);
  });

  it('nimmt den Hinweis weg, sobald sich der Text noch einmal ändert', () => {
    const view = open();
    click(handle(view, 'row', 1));
    click(item('Löschen'));
    expect(notice()).not.toBeNull();
    // „Rückgängig“ nähme sonst das Getippte zurück statt des Löschens.
    view.dispatch({ changes: { from: 0, insert: 'x' }, userEvent: 'input.type' });
    expect(notice()).toBeNull();
  });

  it('hebt die Markierung mit Escape und mit einem Klick daneben auf', () => {
    const view = open();
    click(handle(view, 'column', 0));
    // Das erste Escape schließt nur das Menü, der Griff behält Markierung und Fokus.
    key(item('Links einfügen'), { key: 'Escape' });
    expect(menuItems()).toHaveLength(0);
    expect(document.activeElement).toBe(handle(view, 'column', 0));
    expect(selectedCount(view)).toBe(2);
    key(handle(view, 'column', 0), { key: 'Escape' });
    expect(selectedCount(view)).toBe(0);
    click(handle(view, 'column', 0));
    press(view.contentDOM);
    expect(menuItems()).toHaveLength(0);
    expect(selectedCount(view)).toBe(0);
  });
});

describe('Menü am Griff', () => {
  it('bietet je nach Griff das Passende an', () => {
    const view = open();
    click(handle(view, 'row', 1));
    expect(menuTitles()).toEqual([
      'Darüber einfügen',
      'Darunter einfügen',
      'Duplizieren',
      'Nach oben',
      'Nach unten',
      'Inhalt leeren',
      'Löschen',
    ]);
    click(handle(view, 'column', 0));
    expect(menuTitles()).toEqual([
      'Links einfügen',
      'Rechts einfügen',
      'Duplizieren',
      'Linksbündig',
      'Zentriert',
      'Rechtsbündig',
      'A → Z sortieren',
      'Z → A sortieren',
      'Nach links',
      'Nach rechts',
      'Löschen',
    ]);
    click(widget(view).querySelector('.table-corner-handle'));
    expect(menuTitles()).toEqual([
      'Als Markdown kopieren',
      'Für Tabellenkalkulation kopieren',
      'Quelltext',
      'Tabelle löschen',
    ]);
  });

  it('schließt mit einem zweiten Klick auf denselben Griff', () => {
    const view = open();
    const target = handle(view, 'row', 1);
    click(target);
    press(target);
    click(target);
    expect(menuItems()).toHaveLength(0);
    expect(selectedCount(view)).toBe(0);
    // Ohne offenes Menü öffnet derselbe Klick es wieder, auch wenn die Zeile noch markiert ist.
    click(target);
    key(item('Löschen'), { key: 'Escape' });
    press(target);
    click(target);
    expect(menuItems()).not.toHaveLength(0);
  });

  it('wirkt auf alle markierten Zeilen und sagt, auf wie viele', () => {
    const view = open(ROWS);
    click(handle(view, 'row', 1));
    click(handle(view, 'row', 2), { shiftKey: true });
    expect(menuTitles()[0]).toBe('2 Zeilen markiert');
    expect(item('Nach oben').classList.contains('is-disabled')).toBe(true);
    click(item('Nach unten'));
    expect(firstColumn(view)).toEqual(['3', '1', '2']);
    expect(document.activeElement).toBe(handle(view, 'row', 2));
    expect(selectedCount(view)).toBe(2);
    key(handle(view, 'row', 2), { key: 'Enter' });
    click(item('2 Zeilen löschen'));
    expect(firstColumn(view)).toEqual(['3']);
    expect(notice()?.textContent).toContain('2 Zeilen gelöscht');
  });

  it('verschiebt auch Zeilen mit Lücke dazwischen', () => {
    const view = open(ROWS.replace('| 3 |', '| 3 |\n| 4 |'));
    click(handle(view, 'row', 1));
    click(handle(view, 'row', 3), { ctrlKey: true });
    click(item('Nach unten'));
    expect(firstColumn(view)).toEqual(['2', '1', '4', '3']);
  });

  it('dupliziert, leert und markiert danach die Kopie', () => {
    const view = open(ROWS);
    click(handle(view, 'row', 2));
    click(item('Duplizieren'));
    expect(firstColumn(view)).toEqual(['1', '2', '2', '3']);
    expect(document.activeElement).toBe(handle(view, 'row', 3));
    key(handle(view, 'row', 3), { key: 'ContextMenu' });
    click(item('Inhalt leeren'));
    expect(firstColumn(view)).toEqual(['1', '2', '', '3']);
    expect(notice()?.textContent).toContain('1 Zeile geleert');
  });

  it('sortiert nach dem sichtbaren Text, Zahlen nach ihrem Wert', () => {
    const rows = [
      '| Fach | Note |',
      '| - | - |',
      '| **Zoo** | 1,7 |',
      '| Bio | 10 |',
      '| Ägypten | 1,3 |',
    ];
    const view = open(`Text\n\n${rows.join('\n')}\n\nEnde`);
    click(handle(view, 'column', 0));
    click(item('A → Z sortieren'));
    expect(firstColumn(view)).toEqual(['Ägypten', 'Bio', '**Zoo**']);
    click(handle(view, 'column', 1));
    click(item('Z → A sortieren'));
    expect(firstColumn(view)).toEqual(['Bio', '**Zoo**', 'Ägypten']);
    undo(view);
    undo(view);
    expect(firstColumn(view)).toEqual(['**Zoo**', 'Bio', 'Ägypten']);
  });

  it('kopiert die Tabelle als Markdown und mit Tabulatoren', async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
    try {
      const view = open(DOC.replace('Wien', '[[Wien\\|die Stadt]]'));
      const source = tableText(view);
      const corner = () => click(widget(view).querySelector('.table-corner-handle'));
      corner();
      click(item('Als Markdown kopieren'));
      corner();
      click(item('Für Tabellenkalkulation kopieren'));
      expect(writeText.mock.calls.map(([text]) => text)).toEqual([
        source,
        'Name\tOrt\nAda\tdie Stadt',
      ]);
      await vi.waitFor(() => expect(notice()?.textContent).toBe('Tabelle kopiert.'));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('öffnet sich am Griff mit Eingabe, Leertaste, Menütaste und Umschalt+F10', () => {
    const view = open();
    const keys = [
      { key: 'Enter' },
      { key: ' ' },
      { key: 'ContextMenu' },
      { key: 'F10', shiftKey: true },
    ];
    for (const init of keys) {
      const target = handle(view, 'column', 1);
      expect(key(target, init).defaultPrevented).toBe(true);
      expect(menuItems()).toHaveLength(11);
      expect(selectedCount(view)).toBe(2);
      key(item('Löschen'), { key: 'Escape' });
    }
  });
});

describe('Menü in der Zelle', () => {
  const rightClick = (el: Element) => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event;
  };

  it('bietet Zeile und Spalte als Untermenüs und zeigt, worauf sie wirken', () => {
    const view = open();
    const cell = enter(view, 1, 1);
    cell.setSelectionRange(1, 2);
    expect(rightClick(cell).defaultPrevented).toBe(true);
    expect(menuTitles()).toEqual(['Zeile', 'Spalte']);
    key(item('Zeile'), { key: 'ArrowRight' });
    expect(widget(view).querySelectorAll('td.is-selected')).toHaveLength(2);
    key(item('Duplizieren'), { key: 'ArrowLeft' });
    expect(selectedCount(view)).toBe(0);
    // Ohne Auswahl geht es an derselben Stelle der Zelle weiter.
    key(item('Zeile'), { key: 'Escape' });
    expect(document.activeElement).toBe(cell);
    expect([cell.selectionStart, cell.selectionEnd]).toEqual([1, 2]);
    rightClick(cell);
    key(item('Spalte'), { key: 'Enter' });
    click(item('Löschen'));
    expect(tableText(view).split('\n')[0]).toBe('| Name |');
  });

  it('zeigt in der Kopfzeile gleich das Menü der Spalte', () => {
    const view = open();
    rightClick(input(view, 0, 1).closest('.table-cell')!);
    expect(menuTitles()).toContain('A → Z sortieren');
    expect(selectedCount(view)).toBe(2);
    key(item('Löschen'), { key: 'Escape' });
    expect(selectedCount(view)).toBe(0);
  });

  it('gilt für alle markierten Zeilen, wenn die Zelle dazugehört', () => {
    const view = open(ROWS);
    click(handle(view, 'row', 1));
    click(handle(view, 'row', 2), { shiftKey: true });
    const cell = input(view, 2, 0).closest('.table-cell')!;
    cell.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 }));
    rightClick(cell);
    key(item('Zeile'), { key: 'ArrowRight' });
    expect(menuTitles()).toContain('2 Zeilen markiert');
    key(item('Duplizieren'), { key: 'Tab' });
    expect(selectedCount(view)).toBe(2);
    rightClick(handle(view, 'row', 2));
    expect(menuTitles()[0]).toBe('2 Zeilen markiert');
    rightClick(handle(view, 'row', 3));
    expect(menuTitles()[0]).toBe('Darüber einfügen');
  });
});

describe('Verschieben mit Alt+Pfeil', () => {
  it('nimmt den Cursor mit und lässt die Kopfzeile oben', () => {
    const view = open(ROWS);
    enter(view, 2, 0).setSelectionRange(0, 0);
    key(input(view, 2, 0), { key: 'ArrowUp', altKey: true });
    expect(firstColumn(view)).toEqual(['2', '1', '3']);
    expect(document.activeElement).toBe(input(view, 1, 0));
    expect(input(view, 1, 0).selectionStart).toBe(0);
    // Oben ist Schluss, auch für die Kopfzeile selbst.
    key(input(view, 1, 0), { key: 'ArrowUp', altKey: true });
    enter(view, 0, 0);
    key(input(view, 0, 0), { key: 'ArrowDown', altKey: true });
    expect(firstColumn(view)).toEqual(['2', '1', '3']);
  });

  it('verschiebt Spalten aus der Zelle und vom Griff aus', () => {
    const view = open();
    enter(view, 1, 0);
    key(input(view, 1, 0), { key: 'ArrowRight', altKey: true });
    expect(tableText(view).split('\n')[0]).toBe('| Ort  | Name |');
    expect(document.activeElement).toBe(input(view, 1, 1));
    handle(view, 'column', 1).focus();
    key(handle(view, 'column', 1), { key: 'ArrowLeft', altKey: true });
    expect(tableText(view).split('\n')[0]).toBe('| Name | Ort  |');
    expect(document.activeElement).toBe(handle(view, 'column', 0));
  });
});

describe('Ruhe und Lesbarkeit', () => {
  const near = (view: EditorView) =>
    [...widget(view).querySelectorAll<HTMLElement>('.is-near')].map(
      ({ dataset }) => `${dataset['kind']} ${dataset['index']}`,
    );
  const hover = (el: Element) =>
    el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true, cancelable: true }));

  it('zeigt nur die Griffe an Zeile und Spalte der Zelle unter der Maus', () => {
    const view = open();
    expect(near(view)).toEqual([]);
    hover(input(view, 1, 1));
    expect(near(view)).toEqual(['column 1', 'row 1']);
    hover(input(view, 0, 0));
    expect(near(view)).toEqual(['column 0']);
    widget(view).querySelector('.table-wrapper')?.dispatchEvent(new MouseEvent('pointerleave'));
    expect(near(view)).toEqual([]);
  });

  it('zeigt sie auch an der Zelle mit dem Cursor, die Maus geht vor', () => {
    const view = open();
    enter(view, 1, 0);
    expect(near(view)).toEqual(['column 0', 'row 1']);
    hover(input(view, 0, 1));
    expect(near(view)).toEqual(['column 1']);
    key(input(view, 1, 0), { key: 'Escape' });
    widget(view).querySelector('.table-wrapper')?.dispatchEvent(new MouseEvent('pointerleave'));
    expect(near(view)).toEqual([]);
  });

  it('hebt die Markierung auf, sobald man in eine Zelle geht', () => {
    const view = open();
    click(handle(view, 'row', 1));
    enter(view, 1, 0);
    expect(widget(view).querySelectorAll('.is-selected')).toHaveLength(0);
    expect(document.activeElement).toBe(input(view, 1, 0));
  });

  it('lässt nur überlange Wörter umbrechen, gemessen am sichtbaren Text', () => {
    const url = `https://example.org/${'pfad/'.repeat(8)}`;
    const rows = ['| a | b | c |', '| - | - | - |'];
    const view = open(
      `Text\n\n${[...rows, `| ${url} | Entscheidungsunterstützungssystem | [kurz](${url}) |`].join('\n')}\n`,
    );
    const long = (column: number) => {
      const cell = input(view, 1, column).closest('.table-cell');
      return ['.table-cell-display', '.table-cell-input'].map((part) =>
        cell?.querySelector(part)?.classList.contains('mod-long-word'),
      );
    };
    expect(long(0)).toEqual([true, true]);
    expect(long(1)).toEqual([false, false]);
    expect(long(2)).toEqual([false, true]);
    type(input(view, 1, 0), 'kurz');
    expect(long(0)[1]).toBe(false);
  });

  it('zeigt Icons an Griffen und Quelltext-Knopf und ohne Icons das Wort', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
    const names = ['grip-vertical', 'grip-horizontal', 'table', 'code-xml'];
    const view = open(DOC, 0, new IconRegistry(names.map((name) => [name, svg])));
    expect(handle(view, 'row', 1).querySelector('svg.grip-vertical')).not.toBeNull();
    expect(handle(view, 'column', 0).querySelector('svg.grip-horizontal')).not.toBeNull();
    const source = widget(view).querySelector('.table-source-btn');
    expect(source?.querySelector('svg.code-xml')).not.toBeNull();
    expect(source?.getAttribute('aria-label')).toBe('Quelltext der Tabelle bearbeiten');
    expect(widget(open()).querySelector('.table-source-btn')?.textContent).toBe('Quelltext');
  });
});

describe('Ergänzen', () => {
  it('fügt Spalten und Zeilen per Plus-Knopf ein', () => {
    const view = open();
    click(widget(view).querySelector('th:last-child .table-col-btn:not(.mod-before)'));
    expect(tableText(view).split('\n')[0]).toBe('| Name | Ort  |     |');
    click(widget(view).querySelector('.table-row-btn:not(.mod-before)'));
    expect(tableText(view).split('\n')).toHaveLength(4);
    click(widget(view).querySelector('.table-row-btn.mod-before'));
    expect(tableText(view).split('\n')).toHaveLength(5);
    expect(tableText(view).split('\n')[2]).toMatch(/^\| +\| +\| +\|$/);
    // Der Fokus landet in der neuen Zelle, damit man gleich tippen kann.
    expect(document.activeElement).toBe(input(view, 1, 0));
  });

  it('fügt so viele Spalten ein, wie markiert sind', () => {
    const view = open();
    click(handle(view, 'column', 0));
    click(handle(view, 'column', 1), { shiftKey: true });
    // Alle Spalten markiert: Löschen meint die ganze Tabelle und sagt es.
    expect(menuTitles()).toContain('Tabelle löschen');
    click(item('Links einfügen'));
    expect(tableText(view).split('\n')[0]).toBe('|     |     | Name | Ort  |');
    click(handle(view, 'column', 2));
    click(item('Rechts einfügen'));
    expect(tableText(view).split('\n')[0]).toBe('|     |     | Name |     | Ort  |');
  });

  it('richtet Spalten per Menü aus und verschiebt sie', () => {
    const view = open();
    click(handle(view, 'column', 1));
    click(item('Rechtsbündig'));
    expect(tableText(view).split('\n')[1]).toBe('| ---- | ---: |');
    click(handle(view, 'column', 1));
    expect(item('Rechtsbündig').getAttribute('aria-checked')).toBe('true');
    click(item('Nach links'));
    expect(tableText(view).split('\n')[0]).toBe('| Ort  | Name |');
    expect(tableText(view).split('\n')[1]).toBe('| ---: | ---- |');
    // Noch einmal auf dieselbe Ausrichtung nimmt sie zurück.
    click(handle(view, 'column', 0));
    click(item('Rechtsbündig'));
    expect(tableText(view).split('\n')[1]).toBe('| ---- | ---- |');
  });

  it('springt mit Tab von Zelle zu Zelle und legt in der letzten eine Zeile an', () => {
    const view = open();
    enter(view, 0, 0);
    expect(key(input(view, 0, 0), { key: 'Tab' }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input(view, 0, 1));
    key(input(view, 0, 1), { key: 'Tab' });
    expect(document.activeElement).toBe(input(view, 1, 0));
    key(input(view, 1, 0), { key: 'Tab' });
    key(input(view, 1, 1), { key: 'Tab' });
    expect(widget(view).querySelectorAll('tbody tr')).toHaveLength(2);
    expect(document.activeElement).toBe(input(view, 2, 0));
  });

  it('geht mit Enter eine Zeile tiefer und hängt in der letzten eine an', () => {
    const view = open();
    enter(view, 0, 1);
    key(input(view, 0, 1), { key: 'Enter' });
    expect(document.activeElement).toBe(input(view, 1, 1));
    key(input(view, 1, 1), { key: 'Enter' });
    expect(widget(view).querySelectorAll('tbody tr')).toHaveLength(2);
    expect(document.activeElement).toBe(input(view, 2, 1));
  });

  it('verlässt die Tabelle mit Pfeil nach unten am Ende der letzten Zeile', () => {
    const view = open();
    const last = enter(view, 1, 1);
    last.setSelectionRange(last.value.length, last.value.length);
    key(last, { key: 'ArrowDown' });
    expect(view.state.selection.main.head).toBe(DOC.indexOf('\n\nText danach') + 1);
    expect(view.dom.querySelector('.cm-table-widget')).not.toBeNull();
  });

  it('erreicht die Griffe mit Strg+Pfeil und löscht von dort mit Entf', () => {
    const view = open();
    enter(view, 1, 1);
    key(input(view, 1, 1), { key: 'ArrowUp', ctrlKey: true });
    expect(document.activeElement).toBe(handle(view, 'column', 1));
    key(handle(view, 'column', 1), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(handle(view, 'column', 0));
    enter(view, 1, 0);
    key(input(view, 1, 0), { key: 'ArrowLeft', ctrlKey: true });
    expect(document.activeElement).toBe(handle(view, 'row', 1));
    click(document.activeElement);
    key(handle(view, 'row', 1), { key: 'Delete' });
    expect(widget(view).querySelectorAll('tbody tr')).toHaveLength(0);
  });

  it('macht Rückgängig auch mit Strg+Z in der Zelle', () => {
    const view = open();
    click(handle(view, 'row', 1));
    click(item('Löschen'));
    const header = enter(view, 0, 0);
    expect(key(header, { key: 'z', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(tableText(view)).toBe(TABLE);
  });
});

describe('Tabelle einfügen', () => {
  it('setzt eine leere Tabelle mit Leerzeilen an den Cursor und fokussiert die erste Zelle', () => {
    const view = open('Absatz', 6);
    insertTable(view, 2, 1);
    expect(view.state.doc.toString()).toBe(
      ['Absatz', '', '|     |     |', '| --- | --- |', '|     |     |', ''].join('\n'),
    );
    expect(view.dom.querySelector('.cm-table-widget')).not.toBeNull();
    expect(document.activeElement).toBe(input(view, 0, 0));
  });

  it('nutzt eine leere Zeile als Platz', () => {
    const view = open('a\n\nb', 2);
    insertTable(view, 1, 1);
    expect(view.state.doc.toString()).toBe(
      ['a', '', '|     |', '| --- |', '|     |', '', 'b'].join('\n'),
    );
  });
});

describe('Nur Lesen', () => {
  it('lässt nichts ändern und blendet die Griffe aus', () => {
    const view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: DOC,
        extensions: [mycelMarkdownLanguage(), tableEditor(), EditorView.editable.of(false)],
      }),
    });
    views.push(view);
    forceParsing(view, view.state.doc.length, 1000);
    view.dispatch({});
    expect(widget(view).classList.contains('is-readonly')).toBe(true);
    expect(input(view, 1, 0).readOnly).toBe(true);
    type(input(view, 1, 0), 'Bob');
    click(widget(view).querySelector('.table-row-btn'));
    expect(view.state.doc.toString()).toBe(DOC);
  });
});

describe('Rechtschreibung in den Zellen', () => {
  it('folgt dem Schalter des Editors, auch bei offenen Zellen', () => {
    const view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: DOC,
        extensions: [mycelMarkdownLanguage(), spellcheck(true), tableEditor()],
      }),
    });
    views.push(view);
    forceParsing(view, view.state.doc.length, 1000);
    view.dispatch({});
    expect(input(view, 1, 0).spellcheck).toBe(true);

    setSpellcheck(view, false);
    expect(input(view, 1, 0).spellcheck).toBe(false);
    expect(input(view, 0, 1).spellcheck).toBe(false);

    setSpellcheck(view, true);
    expect(input(view, 1, 0).spellcheck).toBe(true);
  });
});
