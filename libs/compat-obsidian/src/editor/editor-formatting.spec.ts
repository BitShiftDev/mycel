// @vitest-environment jsdom
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import {
  indentLines,
  toggleBlockquote,
  toggleBulletList,
  toggleCheckList,
  toggleFormatting,
  toggleNumberedList,
  type MarkdownFormatting,
} from './editor-formatting';

let view: EditorView;

afterEach(() => view.destroy());

/** Editor mit `|` als Cursor oder zwei `|` als Auswahl; {@link shown} schreibt sie zurück. */
function edit(marked: string): void {
  const [before = '', middle, after] = marked.split('|');
  const doc = before + (middle ?? '') + (after ?? '');
  const head = after === undefined ? before.length : before.length + (middle ?? '').length;
  view = new EditorView({
    state: EditorState.create({ doc, selection: EditorSelection.single(before.length, head) }),
  });
}

function shown(): string {
  const { doc, selection } = view.state;
  const { from, to, empty } = selection.main;
  const text = doc.toString();
  const middle = empty ? '|' : `|${text.slice(from, to)}|`;
  return text.slice(0, from) + middle + text.slice(to);
}

describe('toggleFormatting', () => {
  it('setzt Zeichen um die Auswahl und nimmt sie wieder weg', () => {
    edit('ein |Wort| hier');
    toggleFormatting(view, 'bold');
    expect(shown()).toBe('ein **|Wort|** hier');
    toggleFormatting(view, 'bold');
    expect(shown()).toBe('ein |Wort| hier');
  });

  it('nimmt Zeichen weg, die mit ausgewählt sind', () => {
    edit('|==Wort==|');
    toggleFormatting(view, 'highlight');
    expect(shown()).toBe('|Wort|');
  });

  it('gilt ohne Auswahl für das Wort am Cursor, sonst für die Stelle', () => {
    edit('ein Wo|rt');
    toggleFormatting(view, 'code');
    expect(shown()).toBe('ein `Wo|rt`');
    view.destroy();
    edit('Text. |');
    toggleFormatting(view, 'math');
    expect(shown()).toBe('Text. $|$');
  });

  it('hält fett und kursiv auseinander', () => {
    edit('**|Wort|**');
    toggleFormatting(view, 'italic');
    expect(shown()).toBe('***|Wort|***');
    toggleFormatting(view, 'bold');
    expect(shown()).toBe('*|Wort|*');
  });

  it('meldet unbekannte Auszeichnungen', () => {
    edit('|');
    expect(() => toggleFormatting(view, 'bunt' as MarkdownFormatting)).toThrow('bunt');
  });
});

describe('Listen und Zitate', () => {
  it('wechselt zwischen Absätzen, Aufzählung und Nummerierung', () => {
    edit('|eins\n\nzwei|');
    toggleBulletList(view);
    expect(view.state.doc.toString()).toBe('- eins\n\n- zwei');
    toggleNumberedList(view);
    expect(view.state.doc.toString()).toBe('1. eins\n\n2. zwei');
    toggleNumberedList(view);
    expect(view.state.doc.toString()).toBe('eins\n\nzwei');
  });

  it('macht Aufgaben und hakt sie mit cycle ab', () => {
    edit('  - Milch| kaufen');
    toggleCheckList(view);
    expect(shown()).toBe('  - [ ] Milch| kaufen');
    toggleCheckList(view, true);
    expect(shown()).toBe('  - [x] Milch| kaufen');
    toggleCheckList(view, true);
    expect(shown()).toBe('  - [ ] Milch| kaufen');
    toggleCheckList(view);
    expect(shown()).toBe('  - Milch| kaufen');
  });

  it('zitiert, rückt ein und wieder aus', () => {
    edit('|eins\nzwei|');
    toggleBlockquote(view);
    expect(view.state.doc.toString()).toBe('> eins\n> zwei');
    toggleBlockquote(view);
    indentLines(view, true);
    expect(view.state.doc.toString()).toBe('  eins\n  zwei');
    indentLines(view, false);
    expect(view.state.doc.toString()).toBe('eins\nzwei');
  });
});
