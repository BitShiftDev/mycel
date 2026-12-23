// @vitest-environment jsdom
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { mycelMarkdownLanguage } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { insertLink, insertWikiLink, toggleFormat, type InlineFormat } from './toggle-format';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

/** `|` ist der Cursor, `‹…›` die Auswahl; das Ergebnis kommt in derselben Schreibweise. */
function run(marked: string, action: (view: EditorView) => void): string {
  const from = marked.search(/[|‹]/);
  const to = marked.includes('›') ? marked.indexOf('›') - 1 : from;
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: marked.replace(/[|‹›]/g, ''),
      selection: EditorSelection.single(from, to),
      extensions: [mycelMarkdownLanguage()],
    }),
  });
  action(view);
  const text = view.state.doc.toString();
  const { main } = view.state.selection;
  return main.empty
    ? `${text.slice(0, main.from)}|${text.slice(main.from)}`
    : `${text.slice(0, main.from)}‹${text.slice(main.from, main.to)}›${text.slice(main.to)}`;
}

const toggle = (marked: string, format: InlineFormat = 'bold') =>
  run(marked, (view) => toggleFormat(view, format));

describe('toggleFormat', () => {
  it('setzt die Zeichen um die Auswahl und nimmt sie wieder weg', () => {
    expect(toggle('ein ‹Wort› hier')).toBe('ein **‹Wort›** hier');
    expect(toggle('ein **‹Wort›** hier')).toBe('ein ‹Wort› hier');
    expect(toggle('ein ‹**Wort**› hier')).toBe('ein ‹Wort› hier');
    expect(toggle('‹Wort›', 'highlight')).toBe('==‹Wort›==');
  });

  it('lässt Leerraum am Rand der Auswahl draußen', () => {
    expect(toggle('ein‹ Wort ›hier')).toMatch(/^ein.? ?\*\*‹?Wort›?\*\* ?.?hier$/);
  });

  it('nimmt ohne Auswahl das Wort am Cursor', () => {
    expect(toggle('ein Wo|rt hier')).toBe('ein **Wo|rt** hier');
    expect(toggle('ein **Wo|rt** hier')).toBe('ein Wo|rt hier');
    expect(toggle('ein _Wo|rt_ hier', 'italic')).toBe('ein Wo|rt hier');
  });

  it('setzt ein leeres Paar, verlässt es nach dem Tippen und nimmt es leer zurück', () => {
    expect(toggle('ein | hier')).toBe('ein **|** hier');
    expect(toggle('ein **|** hier')).toBe('ein | hier');
    expect(toggle('ein **Wort|** hier')).toBe('ein **Wort**| hier');
  });

  it('unterscheidet fett und kursiv', () => {
    expect(toggle('**‹Wort›**', 'italic')).toBe('***‹Wort›***');
    expect(toggle('***‹Wort›***', 'italic')).toBe('**‹Wort›**');
    expect(toggle('***‹Wort›***', 'bold')).toBe('*‹Wort›*');
  });

  it('nimmt mitten in einer längeren Stelle die ganze Auszeichnung weg', () => {
    expect(toggle('**zwei Wör|ter** hier')).toBe('zwei Wör|ter hier');
    expect(toggle('**‹zwei› Wörter** hier')).toBe('‹zwei› Wörter hier');
  });

  it('zeichnet über mehrere Zeilen jede einzeln aus, ohne Listenzeichen und Leerzeilen', () => {
    const list = '‹- [ ] eins\n\n> 1. zwei\n# drei›';
    const bold = toggle(list);
    expect(bold.replace(/[‹›]/g, '')).toBe('- [ ] **eins**\n\n> 1. **zwei**\n# **drei**');
    expect(toggle(bold).replace(/[‹›]/g, '')).toBe(list.replace(/[‹›]/g, ''));
  });
});

describe('Links einfügen', () => {
  it('stellt den Cursor dorthin, wo noch etwas fehlt', () => {
    expect(run('ein ‹Wort›', insertLink)).toBe('ein [Wort](|)');
    expect(run('ein |', insertLink)).toBe('ein [|]()');
    expect(run('‹https://mycel.app/a›', insertLink)).toBe('[|](https://mycel.app/a)');
    expect(run('siehe |', insertWikiLink)).toBe('siehe [[|]]');
    expect(run('siehe ‹Mathe›', insertWikiLink)).toBe('siehe [[Mathe|]]');
  });
});
