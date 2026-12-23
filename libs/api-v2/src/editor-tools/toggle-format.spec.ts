import { EditorSelection, EditorState, type TransactionSpec } from '@codemirror/state';
import { mycelMarkdownLanguage } from '@mycel/markdown';
import { describe, expect, it } from 'vitest';
import { formatChange, linkChange, wikiLinkChange, type InlineFormat } from './toggle-format';

/** `|` ist der Cursor, `‹…›` die Auswahl; das Ergebnis kommt in derselben Schreibweise. */
function run(marked: string, change: (state: EditorState) => TransactionSpec): string {
  const from = marked.search(/[|‹]/);
  const to = marked.includes('›') ? marked.indexOf('›') - 1 : from;
  const before = EditorState.create({
    doc: marked.replace(/[|‹›]/g, ''),
    selection: EditorSelection.single(from, to),
    extensions: [mycelMarkdownLanguage()],
  });
  const { state } = before.update(change(before));
  const text = state.doc.toString();
  const { main } = state.selection;
  return main.empty
    ? `${text.slice(0, main.from)}|${text.slice(main.from)}`
    : `${text.slice(0, main.from)}‹${text.slice(main.from, main.to)}›${text.slice(main.to)}`;
}

const toggle = (marked: string, format: InlineFormat = 'bold') =>
  run(marked, (state) => formatChange(state, format));

describe('formatChange', () => {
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
    expect(run('ein ‹Wort›', linkChange)).toBe('ein [Wort](|)');
    expect(run('ein |', linkChange)).toBe('ein [|]()');
    expect(run('‹https://mycel.app/a›', linkChange)).toBe('[|](https://mycel.app/a)');
    expect(run('siehe |', wikiLinkChange)).toBe('siehe [[|]]');
    expect(run('siehe ‹Mathe›', wikiLinkChange)).toBe('siehe [[Mathe|]]');
  });
});
