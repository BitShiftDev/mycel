import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { buildLivePreview } from './live-preview';
import { mycelMarkdownLanguage } from './markdown-language';

/** Zustand mit Cursor an der Stelle von `|` im Text (ohne `|` gilt das Dokumentende). */
function stateOf(textWithCursor: string): EditorState {
  const cursor = textWithCursor.indexOf('|');
  const doc = cursor < 0 ? textWithCursor : textWithCursor.replace('|', '');
  const state = EditorState.create({
    doc,
    selection: EditorSelection.cursor(cursor < 0 ? doc.length : cursor),
    extensions: mycelMarkdownLanguage(),
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state;
}

/** Ausgeblendete Textstücke in Dokumentreihenfolge. */
function hiddenText(state: EditorState): string[] {
  const result: string[] = [];
  buildLivePreview(state).between(0, state.doc.length, (from, to, decoration) => {
    if (decoration.spec.widget === undefined && to > from) {
      result.push(state.doc.sliceString(from, to));
    }
  });
  return result;
}

function lineClasses(state: EditorState): string[] {
  const result: string[] = [];
  buildLivePreview(state).between(0, state.doc.length, (from, _to, decoration) => {
    const cls = decoration.spec.attributes?.class ?? decoration.spec.class;
    if (typeof cls === 'string' && decoration.spec.widget === undefined) {
      result.push(`${state.doc.lineAt(from).number}:${cls}`);
    }
  });
  return result;
}

function widgets(state: EditorState): string[] {
  const result: string[] = [];
  buildLivePreview(state).between(0, state.doc.length, (from, to, decoration) => {
    const widget = decoration.spec.widget as { checked?: boolean } | undefined;
    if (widget) result.push(`${state.doc.sliceString(from, to)}=${String(widget.checked)}`);
  });
  return result;
}

describe('Live Preview', () => {
  it('blendet Markdown-Zeichen außerhalb der Auswahl aus', () => {
    const state = stateOf('|\n**fett** *kursiv* ~~alt~~ ==neu== `code`');
    expect(hiddenText(state)).toEqual(['**', '**', '*', '*', '~~', '~~', '==', '==', '`', '`']);
  });

  it('zeigt die Zeichen des Elements, in dem der Cursor steht', () => {
    expect(hiddenText(stateOf('**fe|tt** *kursiv*'))).toEqual(['*', '*']);
    // Direkt am Rand zählt als berührt, damit man an das Markup herankommt.
    expect(hiddenText(stateOf('**fett**| *kursiv*'))).toEqual(['*', '*']);
  });

  it('blendet bei Überschriften das Rautezeichen samt Leerzeichen aus', () => {
    const state = stateOf('## Titel\n\nText|');
    expect(hiddenText(state)).toEqual(['## ']);
    expect(lineClasses(state)).toEqual(['1:HyperMD-header HyperMD-header-2']);
    expect(hiddenText(stateOf('## Ti|tel'))).toEqual([]);
  });

  it('zeigt bei Links nur den Text', () => {
    expect(hiddenText(stateOf('|\n[Mycel](https://example.org)'))).toEqual([
      '[',
      '](https://example.org)',
    ]);
  });

  it('zeigt bei Wiki-Links das Ziel oder den Alias', () => {
    expect(hiddenText(stateOf('|\n[[Notiz]]'))).toEqual(['[[', ']]']);
    expect(hiddenText(stateOf('|\n[[Notiz|Alias]]'))).toEqual(['[[', 'Notiz|', ']]']);
    expect(hiddenText(stateOf('[[No|tiz]]'))).toEqual([]);
  });

  it('lässt Einbettungen bis zur Leseansicht unverändert', () => {
    expect(hiddenText(stateOf('|\n![[Bild.png]]'))).toEqual([]);
  });

  it('ersetzt Aufgaben-Markierungen durch Checkboxen', () => {
    const state = stateOf('- [ ] offen\n- [x] erledigt\n|');
    expect(widgets(state)).toEqual(['[ ]=false', '[x]=true']);
    expect(widgets(stateOf('- [|x] erledigt'))).toEqual([]);
  });

  it('markiert Zeilen von Codeblöcken, Zitaten und Frontmatter', () => {
    const state = stateOf('---\na: b\n---\n> Zitat\n\n```\ncode\n```\n|');
    expect(lineClasses(state)).toEqual([
      '1:HyperMD-frontmatter',
      '2:HyperMD-frontmatter',
      '3:HyperMD-frontmatter',
      '4:HyperMD-quote',
      '6:HyperMD-codeblock',
      '7:HyperMD-codeblock',
      '8:HyperMD-codeblock',
    ]);
  });

  it('wertet Markup in Codeblöcken nicht aus', () => {
    expect(hiddenText(stateOf('```\n**nicht fett**\n```\n|'))).toEqual([]);
  });
});
