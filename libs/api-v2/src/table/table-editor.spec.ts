// @vitest-environment jsdom
import { history, undo } from '@codemirror/commands';
import { forceParsing } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { mycelMarkdownLanguage, setSpellcheck, spellcheck } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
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

function button(view: EditorView, label: string): HTMLButtonElement {
  const found = [...widget(view).querySelectorAll<HTMLButtonElement>('.table-toolbar-button')].find(
    (candidate) => candidate.textContent === label,
  );
  if (!found) throw new Error(`Knopf „${label}“ fehlt`);
  return found;
}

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
    const selected = widget(view).querySelectorAll('.table-cell.is-selected');
    expect(selected).toHaveLength(2);
    expect(widget(view).querySelector('.table-toolbar')?.textContent).toContain(
      '1 Spalte markiert',
    );
    click(button(view, 'Löschen'));
    expect(tableText(view)).toBe(['| Name |', '| ---- |', '| Ada  |'].join('\n'));
    // Rückgängig statt Rückfrage: die Leiste bietet es an.
    expect(widget(view).querySelector('.table-toolbar')?.textContent).toContain(
      '1 Spalte gelöscht',
    );
    click(button(view, 'Rückgängig'));
    expect(tableText(view)).toBe(TABLE);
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
    expect(widget(view).querySelector('.table-toolbar')?.textContent).toContain(
      'Ganze Tabelle markiert',
    );
    click(button(view, 'Tabelle löschen'));
    expect(view.state.doc.toString()).toBe('Text davor\n\nText danach');
    undo(view);
    expect(view.state.doc.toString()).toBe(DOC);
  });

  it('hebt die Markierung mit Escape und „Fertig“ auf', () => {
    const view = open();
    click(handle(view, 'column', 0));
    key(handle(view, 'column', 0), { key: 'Escape' });
    expect(widget(view).querySelectorAll('.is-selected')).toHaveLength(0);
    click(handle(view, 'column', 0));
    click(button(view, 'Fertig'));
    expect(widget(view).querySelector<HTMLElement>('.table-toolbar')?.hidden).toBe(true);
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
    expect(widget(view).querySelector<HTMLElement>('.table-toolbar')?.hidden).toBe(true);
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

  it('fügt mit der Leiste so viele Spalten ein, wie markiert sind', () => {
    const view = open();
    click(handle(view, 'column', 0));
    click(handle(view, 'column', 1), { shiftKey: true });
    // Beide Spalten markiert: Ganze Tabelle, also keine Einfüge-Knöpfe, nur Löschen.
    expect(() => button(view, 'Links einfügen')).toThrow();
    click(handle(view, 'column', 1), { ctrlKey: true });
    click(button(view, 'Rechts einfügen'));
    expect(tableText(view).split('\n')[0]).toBe('| Name |     | Ort  |');
  });

  it('ordnet Spalten per Leiste an und verschiebt sie', () => {
    const view = open();
    click(handle(view, 'column', 1));
    click(button(view, 'Rechtsbündig'));
    expect(tableText(view).split('\n')[1]).toBe('| ---- | ---: |');
    click(button(view, 'Nach links'));
    expect(tableText(view).split('\n')[0]).toBe('| Ort  | Name |');
    expect(tableText(view).split('\n')[1]).toBe('| ---: | ---- |');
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
    click(button(view, 'Löschen'));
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
