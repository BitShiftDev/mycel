// @vitest-environment jsdom
import { history } from '@codemirror/commands';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CodeMirrorEditor } from './codemirror-editor';
import { Editor } from './editor';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

function setup(text: string) {
  const editorView = new EditorView({
    state: EditorState.create({
      doc: text,
      extensions: [history(), EditorState.allowMultipleSelections.of(true)],
    }),
    parent: document.body,
  });
  return { editor: new CodeMirrorEditor({ editorView }), editorView };
}

describe('CodeMirrorEditor', () => {
  it('is an Editor and exposes the CodeMirror view as cm', () => {
    const { editor, editorView } = setup('');
    expect(editor).toBeInstanceOf(Editor);
    expect(editor.cm).toBe(editorView);
    expect(editor.getDoc()).toBe(editor);
  });

  it('reads lines, ranges and counts zero-based', () => {
    const { editor } = setup('eins\nzwei\ndrei');
    expect(editor.lineCount()).toBe(3);
    expect(editor.lastLine()).toBe(2);
    expect(editor.getLine(1)).toBe('zwei');
    expect(editor.getLine(7)).toBe('');
    expect(editor.getRange({ line: 0, ch: 2 }, { line: 1, ch: 2 })).toBe('ns\nzw');
    // Vertauschte Grenzen liefern denselben Text.
    expect(editor.getRange({ line: 1, ch: 2 }, { line: 0, ch: 2 })).toBe('ns\nzw');
  });

  it('converts between positions and offsets, clamping to the document', () => {
    const { editor } = setup('ab\ncde');
    expect(editor.posToOffset({ line: 1, ch: 1 })).toBe(4);
    expect(editor.offsetToPos(4)).toEqual({ line: 1, ch: 1 });
    expect(editor.posToOffset({ line: 9, ch: 9 })).toBe(6);
    expect(editor.posToOffset({ line: 0, ch: 99 })).toBe(2);
    expect(editor.offsetToPos(-5)).toEqual({ line: 0, ch: 0 });
    expect(editor.offsetToPos(100)).toEqual({ line: 1, ch: 3 });
  });

  it('sets and reports cursor and selections', () => {
    const { editor } = setup('eins\nzwei');
    editor.setCursor(1, 2);
    expect(editor.getCursor()).toEqual({ line: 1, ch: 2 });
    expect(editor.somethingSelected()).toBe(false);

    editor.setSelection({ line: 1, ch: 3 }, { line: 0, ch: 1 });
    expect(editor.getCursor('anchor')).toEqual({ line: 1, ch: 3 });
    expect(editor.getCursor('head')).toEqual({ line: 0, ch: 1 });
    expect(editor.getCursor('from')).toEqual({ line: 0, ch: 1 });
    expect(editor.getCursor('to')).toEqual({ line: 1, ch: 3 });
    expect(editor.getSelection()).toBe('ins\nzwe');
    expect(editor.somethingSelected()).toBe(true);

    editor.setSelections(
      [{ anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 2 } }, { anchor: { line: 1, ch: 4 } }],
      0,
    );
    expect(editor.listSelections()).toEqual([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 2 } },
      { anchor: { line: 1, ch: 4 }, head: { line: 1, ch: 4 } },
    ]);
    expect(editor.getCursor()).toEqual({ line: 0, ch: 2 });
    expect(editor.getSelection()).toBe('ei');
  });

  it('replaces ranges, lines and selections', () => {
    const { editor } = setup('Hallo Welt');
    editor.replaceRange('schöne ', { line: 0, ch: 6 });
    expect(editor.getValue()).toBe('Hallo schöne Welt');
    editor.replaceRange('Moin', { line: 0, ch: 0 }, { line: 0, ch: 5 });
    expect(editor.getValue()).toBe('Moin schöne Welt');

    editor.setSelection({ line: 0, ch: 5 }, { line: 0, ch: 11 });
    editor.replaceSelection('liebe');
    expect(editor.getValue()).toBe('Moin liebe Welt');
    expect(editor.getCursor()).toEqual({ line: 0, ch: 10 });

    editor.setLine(0, 'Neu');
    expect(editor.getValue()).toBe('Neu');
    editor.setValue('eins\nzwei');
    expect(editor.lineCount()).toBe(2);
  });

  it('applies transactions against the old text and selections against the new', () => {
    const { editor } = setup('a b c');
    editor.transaction({
      changes: [
        { from: { line: 0, ch: 0 }, to: { line: 0, ch: 1 }, text: 'AA' },
        { from: { line: 0, ch: 4 }, to: { line: 0, ch: 5 }, text: 'CC' },
      ],
      selection: { from: { line: 0, ch: 7 } },
    });
    expect(editor.getValue()).toBe('AA b CC');
    expect(editor.getCursor()).toEqual({ line: 0, ch: 7 });

    editor.setSelection({ line: 0, ch: 3 }, { line: 0, ch: 4 });
    editor.transaction({ replaceSelection: 'B' });
    expect(editor.getValue()).toBe('AA B CC');
    expect(editor.getCursor()).toEqual({ line: 0, ch: 4 });
  });

  it('undoes, redoes and runs named commands', () => {
    const { editor } = setup('eins\nzwei');
    editor.replaceRange('!', { line: 0, ch: 4 });
    editor.undo();
    expect(editor.getValue()).toBe('eins\nzwei');
    editor.redo();
    expect(editor.getValue()).toBe('eins!\nzwei');

    editor.setCursor(1, 0);
    editor.exec('swapLineUp');
    expect(editor.getValue()).toBe('zwei\neins!');
    editor.exec('goEnd');
    expect(editor.getCursor()).toEqual({ line: 1, ch: 5 });
    expect(() => editor.exec('unbekannt' as never)).toThrow(/Unbekannter Editor-Befehl/);
  });

  it('finds the word at a position', () => {
    const { editor } = setup('Hallo Welt');
    expect(editor.wordAt({ line: 0, ch: 8 })).toEqual({
      from: { line: 0, ch: 6 },
      to: { line: 0, ch: 10 },
    });
    expect(editor.wordAt({ line: 0, ch: 5 })).toEqual({
      from: { line: 0, ch: 0 },
      to: { line: 0, ch: 5 },
    });
  });

  it('processes every selected line in one transaction', () => {
    const { editor, editorView } = setup('eins\n\n- zwei\ndrei\nvier');
    editorView.dispatch({
      selection: EditorSelection.single(0, editorView.state.doc.line(4).from),
    });

    const read: number[] = [];
    editor.processLines(
      (line, text) => {
        read.push(line);
        return text.startsWith('- ');
      },
      (line, _text, isItem) => (isItem ? undefined : { from: { line, ch: 0 }, text: '- ' }),
      true,
    );
    // Zeile 1 ist leer, Zeile 3 berührt die Auswahl nur an ihrem Anfang.
    expect(read).toEqual([0, 2]);
    expect(editor.getValue()).toBe('- eins\n\n- zwei\ndrei\nvier');
    editor.undo();
    expect(editor.getValue()).toBe('eins\n\n- zwei\ndrei\nvier');
  });

  it('reports and sets the scroll position', () => {
    const { editor } = setup('Text');
    editor.scrollTo(null, 0);
    expect(editor.getScrollInfo()).toMatchObject({ top: 0, left: 0 });
    expect(() =>
      editor.scrollIntoView({ from: { line: 0, ch: 0 }, to: { line: 0, ch: 2 } }, true),
    ).not.toThrow();
  });

  it('kennt die Teilansicht, der es gehört, ohne sie aufzuzählen', () => {
    const { editorView } = setup('');
    const component = { file: null };
    const editor = new CodeMirrorEditor({ editorView }, component);
    expect(editor.editorComponent).toBe(component);
    expect(Object.keys(editor)).not.toContain('editorComponent');
    expect(editor.activeCM).toBe(editorView);
  });

  it('schaltet Auszeichnungen und Listen für Plugins', () => {
    const { editor } = setup('eins');
    editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 4 });
    editor.toggleMarkdownFormatting('bold');
    expect(editor.getValue()).toBe('**eins**');
    editor.toggleMarkdownFormatting('bold');
    editor.toggleBulletList();
    expect(editor.getValue()).toBe('- eins');
    editor.toggleNumberList();
    editor.toggleCheckList();
    expect(editor.getValue()).toBe('1. [ ] eins');
    editor.toggleCheckList();
    editor.toggleNumberList();
    editor.toggleBlockquote();
    expect(editor.getValue()).toBe('> eins');
  });

  it('klemmt coordsAtPos auf das Dokument', () => {
    const { editor } = setup('eins');
    // jsdom misst nichts; geprüft ist nur, dass Stellen außerhalb nicht werfen.
    expect(() => editor.coordsAtPos(99)).not.toThrow();
    expect(() => editor.coordsAtPos({ line: 9, ch: 9 })).not.toThrow();
  });
});
