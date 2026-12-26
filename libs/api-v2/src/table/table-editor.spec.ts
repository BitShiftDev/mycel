// @vitest-environment jsdom
import { history, undo } from '@codemirror/commands';
import { forceParsing } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { mycelMarkdownLanguage, setSpellcheck, spellcheck } from '@mycel/markdown';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cellFieldOf, lastCellFieldOf, placeInCell } from '../editor/cell-field';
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

  it('maskiert senkrechte Striche und schreibt Zeilenumbrüche als <br>', () => {
    const view = open();
    type(input(view, 1, 0), 'a|b\nc');
    expect(tableText(view)).toContain('a\\|b<br>c');
  });
});

describe('Markieren und Löschen', () => {
  it('zeigt und behält Zellen, die über die Kopfzeile hinausragen', () => {
    const view = open('Text\n\n| Name | Ort |\n| --- | --- |\n| [[Ada|A.]] | Wien |\n\nEnde');
    expect(input(view, 1, 2).value).toBe('Wien');
    type(enter(view, 0, 0), 'Namen');
    expect(tableText(view).split('\n')).toEqual([
      '| Namen | Ort  |      |',
      '| ----- | ---- | ---- |',
      '| [[Ada | A.]] | Wien |',
    ]);
  });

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

describe('Klick in das Feld einer Zelle', () => {
  it('lässt Cursor und markierten Text, wo sie sind', () => {
    const view = open();
    const field = enter(view, 1, 0);
    field.setSelectionRange(1, 2);
    click(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([1, 2]);
  });
});

describe('Tastatur nach Escape', () => {
  /** Verlässt eine Zelle mit Escape; danach hat die Tabelle den Fokus. */
  function escape(view: EditorView, row: number, column: number): HTMLElement {
    key(enter(view, row, column), { key: 'Escape' });
    expect(document.activeElement).toBe(widget(view));
    return widget(view);
  }

  it('markiert die Zelle und geht mit Enter, F2 und Escape in sie zurück', () => {
    const view = open();
    for (const name of ['Enter', 'F2', 'Escape']) {
      const table = escape(view, 1, 1);
      expect(selectedCount(view)).toBe(1);
      key(table, { key: name });
      expect(document.activeElement).toBe(input(view, 1, 1));
      expect(selectedCount(view)).toBe(0);
    }
  });

  it('geht mit Pfeilen und Tab zur Nachbarzelle', () => {
    const view = open();
    key(escape(view, 0, 0), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(input(view, 1, 0));
    key(escape(view, 0, 1), { key: 'Tab' });
    expect(document.activeElement).toBe(input(view, 1, 0));
    key(escape(view, 1, 0), { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(input(view, 0, 1));
  });

  it('schreibt beim Tippen in der Zelle weiter, aber nicht bei Tastenkürzeln', () => {
    const view = open();
    const table = escape(view, 1, 0);
    key(table, { key: 'b', ctrlKey: true });
    expect(document.activeElement).toBe(table);
    const event = key(table, { key: 'b' });
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(input(view, 1, 0));
    expect(input(view, 1, 0).selectionStart).toBe('Ada'.length);
  });

  it('findet auch vom Griff und nach dem Löschen einer Zeile zurück', () => {
    const view = open(ROWS);
    handle(view, 'row', 2).focus();
    key(handle(view, 'row', 2), { key: 'Escape' });
    key(widget(view), { key: 'Enter' });
    expect(document.activeElement).toBe(input(view, 2, 0));
    click(handle(view, 'row', 3));
    click(item('Löschen'));
    expect(document.activeElement).toBe(widget(view));
    key(widget(view), { key: 'Enter' });
    expect(document.activeElement).toBe(input(view, 2, 0));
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
  it('fügt Spalten und Zeilen ein: an den Leisten am Ende, am Plus dazwischen', () => {
    const view = open();
    click(widget(view).querySelector('.table-col-btn.mod-end'));
    expect(tableText(view).split('\n')[0]).toBe('| Name | Ort  |     |');
    click(widget(view).querySelector('th:first-child .table-col-btn:not(.mod-before)'));
    expect(tableText(view).split('\n')[0]).toBe('| Name |     | Ort  |     |');
    click(widget(view).querySelector('.table-row-btn.mod-end'));
    expect(tableText(view).split('\n')).toHaveLength(4);
    click(widget(view).querySelector('.table-row-btn.mod-before'));
    expect(tableText(view).split('\n')).toHaveLength(5);
    expect(tableText(view).split('\n')[2]).toMatch(/^(\| +){4}\|$/);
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

/** Feste Maße, weil jsdom nichts anordnet: Spalten 100 und Zeilen 30 Punkte groß, ab (0, 0). */
function layout(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const row = this.closest('tr');
    const table = this.closest('table');
    if (!row || !table) return new DOMRect(0, 0, 0, 0);
    const top = [...table.rows].indexOf(row) * 30;
    const cell = this.closest<HTMLTableCellElement>('th, td');
    return cell
      ? new DOMRect(cell.cellIndex * 100, top, 100, 30)
      : new DOMRect(0, top, row.cells.length * 100, 30);
  });
}

function pointer(el: Element | Window, type: string, x: number, y: number, init = {}): void {
  el.dispatchEvent(
    new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, ...init }),
  );
}

/** Lässt los, samt dem Klick, den der Browser danach meldet. */
function release(el: Element, x: number, y: number, init = {}): void {
  pointer(window, 'pointerup', x, y, init);
  click(el, init);
}

/** Drückt auf `el`, zieht über die Stellen und lässt los. */
function drag(el: Element, from: [number, number], ...path: [number, number][]): void {
  pointer(el, 'pointerdown', ...from);
  for (const point of path) pointer(window, 'pointermove', ...point);
  release(el, ...(path.at(-1) ?? from));
}

const GRID_LINES = [
  '| a | b | c |',
  '| - | - | - |',
  '| 1 | 2 | 3 |',
  '| 4 | 5 | 6 |',
  '| 7 | 8 | 9 |',
];
const GRID = `Text\n\n${GRID_LINES.join('\n')}\n\nEnde`;

/** Die Zellen ohne Leerraum, je Zeile ein Text. */
function rowsOf(view: EditorView): string[] {
  return [...widget(view).querySelectorAll('tr')].map((tr) =>
    [...tr.querySelectorAll('textarea')].map(({ value }) => value || '_').join(''),
  );
}

function selected(view: EditorView): string {
  return [...widget(view).querySelectorAll('.table-cell.is-selected textarea')]
    .map((el) => (el as HTMLTextAreaElement).value || '_')
    .join('');
}

/** Meldet Kopieren, Ausschneiden oder Einfügen am Element; liefert den Inhalt danach. */
function clipboard(
  type: 'copy' | 'cut' | 'paste',
  target: Element,
  data: Record<string, string> = {},
): { data: Record<string, string>; handled: boolean } {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, {
    clipboardData: {
      files: [],
      getData: (format: string) => data[format] ?? '',
      setData: (format: string, value: string) => (data[format] = value),
    },
  });
  target.dispatchEvent(event);
  return { data, handled: event.defaultPrevented };
}

describe('Ziehen am Griff', () => {
  beforeEach(layout);
  afterEach(() => vi.restoreAllMocks());

  const line = (view: EditorView) => widget(view).querySelector<HTMLElement>('.table-line')!;

  it('sortiert eine Zeile um, markiert sie und öffnet kein Menü', () => {
    const view = open(GRID);
    drag(handle(view, 'row', 1), [0, 45], [0, 50], [0, 118]);
    expect(rowsOf(view)).toEqual(['abc', '456', '789', '123']);
    expect(selected(view)).toBe('123');
    expect(document.activeElement).toBe(handle(view, 'row', 3));
    expect(menuItems()).toHaveLength(0);
    expect(line(view).classList.contains('is-shown')).toBe(false);
    undo(view);
    expect(tableText(view)).toBe(GRID_LINES.join('\n'));
  });

  it('zeigt beim Ziehen, wo die Spalte landet, und nie über der Kopfzeile', () => {
    const view = open(GRID);
    pointer(handle(view, 'column', 2), 'pointerdown', 250, 0);
    pointer(window, 'pointermove', 110, 5);
    expect(line(view).className).toBe('table-line mod-column is-shown');
    expect(line(view).style.left).toBe('100px');
    release(widget(view), 110, 5);
    expect(rowsOf(view)[0]).toBe('acb');
    pointer(handle(view, 'row', 3), 'pointerdown', 0, 105);
    pointer(window, 'pointermove', 0, 2);
    expect(line(view).style.top).toBe('30px');
    release(widget(view), 0, 2);
    expect(rowsOf(view)).toEqual(['acb', '798', '132', '465']);
  });

  it('nimmt alle markierten Zeilen mit', () => {
    const view = open(GRID);
    click(handle(view, 'row', 1));
    click(handle(view, 'row', 2), { shiftKey: true });
    drag(handle(view, 'row', 2), [0, 75], [0, 119]);
    expect(rowsOf(view)).toEqual(['abc', '789', '123', '456']);
    expect(selected(view)).toBe('123456');
  });

  it('bleibt bei kleinem Zittern ein Klick und bricht mit Escape ab', () => {
    const view = open(GRID);
    drag(handle(view, 'row', 1), [0, 45], [1, 46]);
    expect(menuItems()).not.toHaveLength(0);
    key(item('Löschen'), { key: 'Escape' });
    key(handle(view, 'row', 1), { key: 'Escape' });

    pointer(handle(view, 'row', 1), 'pointerdown', 0, 45);
    pointer(window, 'pointermove', 0, 118);
    key(handle(view, 'row', 1), { key: 'Escape' });
    release(handle(view, 'row', 1), 0, 118);
    expect(rowsOf(view)).toEqual(['abc', '123', '456', '789']);
    expect(selected(view)).toBe('');
    expect(menuItems()).toHaveLength(0);
  });

  it('bricht ab, wenn sich der Text währenddessen ändert', () => {
    const view = open(GRID);
    pointer(handle(view, 'row', 1), 'pointerdown', 0, 45);
    pointer(window, 'pointermove', 0, 118);
    view.dispatch({ changes: { from: GRID.indexOf('9'), insert: '9' } });
    release(handle(view, 'row', 1), 0, 118);
    expect(menuItems()).toHaveLength(0);
    expect(rowsOf(view)).toEqual(['abc', '123', '456', '7899']);
  });
});

describe('Einfügelinie', () => {
  beforeEach(layout);
  afterEach(() => vi.restoreAllMocks());

  const hover = (el: Element, x: number, y: number) => pointer(el, 'pointermove', x, y);
  const near = (view: EditorView) =>
    [...widget(view).querySelectorAll<HTMLElement>('[data-edge].is-near')].map(
      ({ dataset }) => `${dataset['edge']} ${dataset['at']}`,
    );
  const shown = (view: EditorView) =>
    widget(view).querySelector('.table-line')!.classList.contains('is-shown');

  it('erscheint nur nah an einer Kante, an der sich einfügen lässt', () => {
    const view = open(GRID);
    const at = (row: number, column: number, x: number, y: number) => {
      hover(input(view, row, column), x, y);
      return near(view);
    };
    expect(at(1, 1, 150, 45)).toEqual([]);
    expect(shown(view)).toBe(false);
    expect(at(1, 1, 198, 45)).toEqual(['column 2']);
    expect(shown(view)).toBe(true);
    expect(at(1, 1, 150, 58)).toEqual(['row 2']);
    // Oben über der Kopfzeile und am Ende gibt es keine; dort stehen die Leisten.
    expect(at(0, 1, 150, 1)).toEqual([]);
    expect(at(3, 2, 298, 105)).toEqual([]);
    expect(at(3, 1, 150, 119)).toEqual([]);
    widget(view).querySelector('.table-wrapper')?.dispatchEvent(new MouseEvent('pointerleave'));
    expect(shown(view)).toBe(false);
  });

  it('lässt an den Griffen Platz für beides und fügt mit einem Klick ein', () => {
    const view = open(GRID);
    hover(handle(view, 'row', 1), 0, 45);
    expect(near(view)).toEqual([]);
    hover(handle(view, 'row', 1), 0, 54);
    expect(near(view)).toEqual(['row 2']);
    hover(handle(view, 'column', 0), 20, 0);
    expect(near(view)).toEqual(['column 0']);
    hover(handle(view, 'column', 0), 95, 0);
    const plus = widget(view).querySelector('.is-near[data-edge]')!;
    // Auf dem Plus selbst bleibt es, auch weiter weg von der Kante.
    hover(plus, 111, 0);
    expect(near(view)).toEqual(['column 1']);
    pointer(plus, 'pointerdown', 111, 0);
    expect(near(view)).toEqual(['column 1']);
    click(plus);
    expect(rowsOf(view)[0]).toBe('a_bc');
    expect(shown(view)).toBe(false);
  });
});

describe('Zellbereiche', () => {
  beforeEach(layout);
  afterEach(() => vi.restoreAllMocks());

  /** Markiert vom ersten zum zweiten Punkt, gezählt in Zeilen und Spalten. */
  const mark = (view: EditorView, from: [number, number], to: [number, number]) =>
    drag(
      input(view, ...from).closest('.table-cell')!,
      [from[1] * 100 + 50, from[0] * 30 + 15],
      [to[1] * 100 + 50, to[0] * 30 + 15],
    );

  it('markiert beim Ziehen über Zellen ein Rechteck, in alle Richtungen', () => {
    const view = open(GRID);
    mark(view, [2, 2], [1, 1]);
    expect(selected(view)).toBe('2356');
    // Der Klick nach dem Loslassen setzt den Cursor nicht in eine Zelle.
    expect(document.activeElement).toBe(widget(view));
    enter(view, 1, 0);
    expect(selected(view)).toBe('');
  });

  it('lässt Ziehen in der eigenen Zelle beim Text', () => {
    const view = open(GRID);
    drag(input(view, 1, 1).closest('.table-cell')!, [110, 40], [180, 50]);
    expect(selected(view)).toBe('');
    expect(document.activeElement).toBe(input(view, 1, 1));
  });

  it('reicht mit Umschalt+Klick von der Zelle mit dem Cursor bis hierher', () => {
    const view = open(GRID);
    enter(view, 1, 0);
    const target = input(view, 2, 1).closest('.table-cell')!;
    pointer(target, 'pointerdown', 150, 75, { shiftKey: true });
    release(target, 150, 75, { shiftKey: true });
    expect(selected(view)).toBe('1245');
    const further = input(view, 3, 0).closest('.table-cell')!;
    pointer(further, 'pointerdown', 50, 105, { shiftKey: true });
    release(further, 50, 105, { shiftKey: true });
    expect(selected(view)).toBe('147');
  });

  it('beginnt mit Umschalt+Pfeil am Rand der Zelle und wächst und schrumpft weiter', () => {
    const view = open(GRID.replace('| 5 |', '| 55 |'));
    const cell = enter(view, 2, 1);
    cell.setSelectionRange(1, 1);
    expect(key(cell, { key: 'ArrowRight', shiftKey: true }).defaultPrevented).toBe(false);
    expect(selected(view)).toBe('');
    cell.setSelectionRange(1, 2);
    key(cell, { key: 'ArrowRight', shiftKey: true });
    expect(selected(view)).toBe('556');
    key(widget(view), { key: 'ArrowUp', shiftKey: true });
    expect(selected(view)).toBe('23556');
    key(widget(view), { key: 'ArrowLeft', shiftKey: true });
    key(widget(view), { key: 'ArrowLeft', shiftKey: true });
    key(widget(view), { key: 'ArrowLeft', shiftKey: true });
    expect(selected(view)).toBe('12455');
    // Escape führt zurück in die Zelle, ein Pfeil in die daneben.
    key(widget(view), { key: 'Escape' });
    expect(document.activeElement).toBe(cell);
    cell.setSelectionRange(0, 2, 'backward');
    key(cell, { key: 'ArrowLeft', shiftKey: true });
    key(widget(view), { key: 'ArrowDown' });
    expect(selected(view)).toBe('');
    expect(document.activeElement).toBe(input(view, 3, 1));
  });

  it('leert mit Entf nur diese Zellen und bietet Rückgängig an', () => {
    const view = open(GRID.replace('| 1 |', '| |'));
    type(enter(view, 1, 0), '1');
    mark(view, [1, 0], [2, 1]);
    key(widget(view), { key: 'Delete' });
    expect(rowsOf(view)).toEqual(['abc', '__3', '__6', '789']);
    expect(notice()?.textContent).toContain('4 Zellen geleert');
    // Rückgängig nimmt nur das Leeren zurück, auch wenn gerade erst etwas anderes geschah.
    click(notice()!.querySelector('.notice-action'));
    expect(rowsOf(view)).toEqual(['abc', '123', '456', '789']);
  });

  it('kopiert mit Tabulatoren und als Markdown, auch wenn der Editor das Ereignis meldet', () => {
    const view = open(GRID.replace('| 2 |', '| **2** |'));
    mark(view, [1, 1], [2, 2]);
    const { data, handled } = clipboard('copy', view.contentDOM);
    expect(handled).toBe(true);
    expect(data).toEqual({
      'text/plain': '2\t3\n5\t6',
      'text/markdown': '| **2** | 3   |\n| ----- | --- |\n| 5     | 6   |',
    });
    // Ohne Markierung gehört Kopieren wieder dem Editor.
    enter(view, 1, 0);
    expect(clipboard('copy', input(view, 1, 0)).data).toEqual({});
  });

  it('schneidet aus: Zellen werden leer, ganze Zeilen verschwinden', () => {
    const view = open(GRID);
    mark(view, [1, 0], [1, 1]);
    expect(clipboard('cut', view.contentDOM).data['text/plain']).toBe('1\t2');
    expect(rowsOf(view)).toEqual(['abc', '__3', '456', '789']);
    click(handle(view, 'row', 2));
    key(item('Löschen'), { key: 'Escape' });
    expect(clipboard('cut', view.contentDOM).data['text/plain']).toBe('4\t5\t6');
    expect(rowsOf(view)).toEqual(['abc', '__3', '789']);
  });

  it('bietet im Menü Kopieren und Leeren an und die Zeilen und Spalten des Rechtecks', () => {
    const view = open(GRID);
    mark(view, [0, 0], [2, 1]);
    const cell = input(view, 1, 1).closest('.table-cell')!;
    pointer(cell, 'pointerdown', 150, 45, { button: 2 });
    pointer(cell, 'contextmenu', 150, 45);
    expect(menuTitles()).toEqual([
      '6 Zellen markiert',
      'Als Markdown kopieren',
      'Für Tabellenkalkulation kopieren',
      'Inhalt leeren',
      'Zeile',
      'Spalte',
    ]);
    key(item('Zeile'), { key: 'ArrowRight' });
    expect(selected(view)).toBe('123456');
    click(item('2 Zeilen löschen'));
    expect(rowsOf(view)).toEqual(['abc', '789']);
  });
});

describe('Einfügen aus der Zwischenablage', () => {
  it('füllt ab der Zelle, erweitert die Tabelle und markiert das Eingefügte', () => {
    const view = open(GRID);
    const cell = enter(view, 3, 2);
    expect(clipboard('paste', cell, { 'text/plain': 'x\ty\nz\t0\n' }).handled).toBe(true);
    expect(rowsOf(view)).toEqual(['abc_', '123_', '456_', '78xy', '__z0']);
    expect(selected(view)).toBe('xyz0');
    expect(document.activeElement).toBe(widget(view));
    undo(view);
    expect(tableText(view)).toBe(GRID_LINES.join('\n'));
  });

  it('fügt in ein Rechteck ab seiner Ecke ein', () => {
    const view = open(GRID);
    const cell = enter(view, 2, 1);
    key(cell, { key: 'ArrowRight', shiftKey: true });
    clipboard('paste', view.contentDOM, { 'text/plain': 'x\ty' });
    expect(rowsOf(view)).toEqual(['abc', '123', '4xy', '789']);
    clipboard('paste', view.contentDOM, { 'text/plain': 'eins\r\nzwei' });
    expect(input(view, 2, 1).value).toBe('eins\nzwei');
    expect(tableText(view)).toContain('eins<br>zwei');
  });

  it('setzt eine einzelne Zelle und mehrzeiligen Text an den Cursor', () => {
    const view = open(GRID);
    const cell = enter(view, 1, 0);
    clipboard('paste', cell, {
      'text/html': '<table><tr><td>oben<br>unten</td></tr></table>',
      'text/plain': '"oben\nunten"\r\n',
    });
    expect(cell.value).toBe('1oben\nunten');
    cell.setSelectionRange(0, 1);
    clipboard('paste', cell, { 'text/plain': 'x\r\ny\r\n' });
    expect(cell.value).toBe('x\nyoben\nunten');
    expect(cell.selectionStart).toBe(3);
    // Eine Zeile überlässt die Zelle dem Browser.
    expect(clipboard('paste', cell, { 'text/plain': 'nur Text' }).handled).toBe(false);
  });

  it('macht aus kopierten Zellen im Text daneben eine Tabelle', () => {
    const view = open('Davor\n\nweg', 7);
    view.dispatch({ selection: { anchor: 7, head: 10 } });
    const markdown = '| a   |\n| --- |\n| 1   |';
    clipboard('paste', view.contentDOM, { 'text/markdown': markdown, 'text/plain': 'a\n1' });
    expect(view.state.doc.toString()).toBe(`Davor\n\n\n\n${markdown}\n`);
    expect(view.dom.querySelector('.cm-table-widget')).not.toBeNull();
  });
});

describe('Tabelle aus der Zwischenablage im Text', () => {
  const EVEN = TABLE.replace('Ort |', 'Ort  |').replace('| --- |', '| ---- |');
  const EXCEL = { 'text/plain': 'Name\tOrt\r\nAda\tWien\r\n' };
  const notice = () => document.querySelector<HTMLElement>('.notice');

  it('wird zur Tabelle und lässt sich als Text behalten', () => {
    const view = open('Davor weg\n', 9);
    view.dispatch({ selection: { anchor: 6, head: 9 } });
    expect(clipboard('paste', view.contentDOM, EXCEL).handled).toBe(true);
    expect(view.state.doc.toString()).toBe(`Davor \n\n${EVEN}\n\n`);
    expect(view.dom.querySelector('.cm-table-widget')).not.toBeNull();
    expect(notice()?.textContent).toContain('Als Tabelle eingefügt');
    click(notice()!.querySelector('button, a'));
    expect(view.state.doc.toString()).toBe('Davor Name\tOrt\nAda\tWien\n\n');
    undo(view);
    expect(view.state.doc.toString()).toBe('Davor weg\n');
  });

  it('lässt eingerückten Code, eine einzelne Zeile und Text in Code in Ruhe', () => {
    const view = open('```\n\n```\n\n', 10);
    for (const text of ['\ta\n\tb', 'a\tb', 'a\tb\nc', 'a\nb']) {
      expect(clipboard('paste', view.contentDOM, { 'text/plain': text }).data).toBeDefined();
      expect(view.dom.querySelector('.cm-table-widget')).toBeNull();
      expect(notice()).toBeNull();
    }
    view.dispatch({ selection: { anchor: 4 } });
    clipboard('paste', view.contentDOM, EXCEL);
    expect(notice()).toBeNull();
  });
});

describe('Lange Tabellen', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('halten beim Schreiben ihre Spalten fest und passen sie in Pausen an', () => {
    vi.useFakeTimers();
    let width = 80;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(0, 0, width, 20),
    );
    const rows = Array.from({ length: 120 }, (_, row) => `| ${row} | x |`);
    const view = open(['Text', '', '| a | b |', '| --- | --- |', ...rows].join('\n'));
    const table = widget(view).querySelector('table')!;
    const widths = () => [...table.querySelectorAll('col')].map((col) => col.style.width);
    const cell = enter(view, 5, 0);
    expect(widths()).toEqual(['80px', '80px']);
    width = 120;
    type(cell, 'länger');
    expect(widths()).toEqual(['80px', '80px']);
    vi.runOnlyPendingTimers();
    expect(widths()).toEqual(['120px', '120px']);
    enter(view, 6, 0);
    expect(widths()).toHaveLength(2);
    input(view, 6, 0).blur();
    expect(widths()).toEqual([]);
    expect(table.style.tableLayout).toBe('');
  });
});

describe('Tabelle am Anfang der Notiz', () => {
  const NOTE = `${TABLE}\n\nEnde`;

  it('steht beim Öffnen als Tabelle da, der Quelltext erst auf Wunsch', () => {
    const view = open(NOTE);
    type(enter(view, 1, 0), 'Eva');
    undo(view);
    expect(input(view, 1, 0).value).toBe('Ada');
    click(widget(view).querySelector('.table-source-btn'));
    expect(view.dom.querySelector('.cm-table-widget')).toBeNull();
  });

  it('verliert durch Entf nichts und rückt mit Enter nach unten', () => {
    const view = open(NOTE);
    view.dispatch({ changes: { from: 0, to: 1 }, userEvent: 'delete.forward' });
    expect(view.state.doc.toString()).toBe(NOTE);
    view.dispatch({ changes: { from: 0, insert: '\n' }, userEvent: 'input' });
    expect(view.state.doc.toString()).toBe(`\n${NOTE}`);
  });

  it('bekommt beim Tippen davor einen Absatz über sich', () => {
    const view = open(NOTE);
    view.dispatch({
      changes: { from: 0, insert: 'x' },
      selection: { anchor: 1 },
      userEvent: 'input.type',
    });
    expect(view.state.doc.toString()).toBe(`x\n\n${NOTE}`);
    expect(view.state.selection.main.head).toBe(1);
    widget(view);
  });

  it('nimmt mit Pfeil nach unten den Cursor in die erste Zelle', () => {
    const view = open(NOTE);
    key(view.contentDOM, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(input(view, 0, 0));
  });

  it('bekommt eine eingefügte Tabelle vor sich', () => {
    const view = open(NOTE);
    insertTable(view, 1, 1);
    expect(view.dom.querySelectorAll('.cm-table-widget')).toHaveLength(2);
    expect(view.state.doc.toString()).toMatch(/^\|\s+\|\n\| --- \|\n\|\s+\|\n\n\| Name/);
  });
});

describe('Tabellen in Zitaten, Callouts und Listen', () => {
  const EVEN = TABLE.replace('Ort |', 'Ort  |').replace('| --- |', '| ---- |');
  const nested = (prefix: string) => EVEN.replaceAll(/^/gm, prefix);

  it.each([
    ['Zitat', '> Text\n>\n', '> '],
    ['Callout', '> [!note] Titel\n', '> '],
    ['Zitat im Zitat', '> > Text\n> >\n', '> > '],
    ['Liste', '- Punkt\n\n', '  '],
    ['Zitat in der Liste', '- Punkt\n\n  > Text\n  >\n', '  > '],
  ])('bearbeitet eine Tabelle im %s und behält, was davor steht', (_name, before, prefix) => {
    const view = open(`${before}${nested(prefix)}\n\nEnde`);
    type(enter(view, 1, 1), 'Linz');
    key(input(view, 1, 1), { key: 'Enter' });
    type(input(view, 2, 1), 'Graz');
    expect(view.state.doc.toString()).toBe(
      `${before}${nested(prefix).replace('Wien', 'Linz')}\n${prefix}|      | Graz |\n\nEnde`,
    );
  });

  it('lässt eine Tabelle hinter dem Listenzeichen als Quelltext stehen', () => {
    const view = open(`Text\n\n- ${TABLE.replaceAll('\n', '\n  ')}\n`);
    expect(view.dom.querySelector('.cm-table-widget')).toBeNull();
  });
});

describe('Links in der Zelle', () => {
  it('bearbeitet bei einem Klick die Zelle, statt der Adresse zu folgen', () => {
    const view = open(DOC.replace('Wien', '[[Wien]]'));
    const link = widget(view).querySelector('a.internal-link')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input(view, 1, 1));
  });
});

describe('Umbruch in der Zelle', () => {
  it('schreibt mit Umschalt+Enter <br> und zeigt es als Umbruch', () => {
    const view = open();
    const cell = enter(view, 1, 1);
    cell.setSelectionRange(2, 2);
    expect(key(cell, { key: 'Enter', shiftKey: true }).defaultPrevented).toBe(true);
    expect(cell.value).toBe('Wi\nen');
    expect(cell.selectionStart).toBe(3);
    expect(tableText(view)).toContain('| Wi<br>en |');
    cell.blur();
    const display = cell.closest('.table-cell')!.querySelector('.table-cell-display')!;
    expect(display.querySelectorAll('br')).toHaveLength(1);
    expect(input(open(DOC.replace('Wien', 'a<br/>b')), 1, 1).value).toBe('a\nb');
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

  it('lässt die Eigenschaften ganz, wenn der Cursor noch davor steht', () => {
    const view = open('---\nart: Pilz\n---\n\nText');
    insertTable(view, 1, 1);
    expect(view.state.doc.toString()).toMatch(/^---\nart: Pilz\n---\n\n\|\s+\|\n/);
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
    for (const button of widget(view).querySelectorAll('.table-row-btn, .table-col-btn')) {
      click(button);
    }
    clipboard('paste', input(view, 1, 0), { 'text/plain': 'a\tb' });
    key(enter(view, 1, 0), { key: 'Enter', shiftKey: true });
    // Markieren und Kopieren geht trotzdem.
    key(input(view, 1, 0), { key: 'ArrowRight', shiftKey: true });
    expect(clipboard('copy', view.contentDOM).data['text/plain']).toBe('Ada\tWien');
    clipboard('cut', view.contentDOM);
    clipboard('paste', view.contentDOM, { 'text/plain': 'a\tb' });
    key(widget(view), { key: 'Delete' });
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

describe('Cursor einer Zelle für andere', () => {
  it('nennt die Stelle der Zelle auch, wenn der Fokus auf einem Knopf liegt', () => {
    const view = open();
    const field = enter(view, 1, 1);
    const at = view.state.doc.toString().indexOf('Wien');
    field.setSelectionRange(1, 3);
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    expect(cellFieldOf(view)).toBeNull();
    expect(lastCellFieldOf(view)?.selection()).toEqual({ anchor: at + 1, head: at + 3 });

    view.dispatch({ selection: { anchor: 0 } });
    expect(lastCellFieldOf(view)).toBeNull();
  });

  it('setzt den Cursor in die Zelle zu einer Stelle, wenn man zuletzt in einer schrieb', () => {
    const view = open();
    const at = view.state.doc.toString().indexOf('Ada');
    expect(placeInCell(view, at, at)).toBe(false);

    enter(view, 1, 1);
    expect(placeInCell(view, at + 2, at + 2)).toBe(true);
    expect(document.activeElement).toBe(input(view, 1, 0));
    expect(input(view, 1, 0).selectionStart).toBe(2);
    // Außerhalb der Tabelle gilt der Cursor des Editors.
    expect(placeInCell(view, 0, 0)).toBe(false);
  });
});
