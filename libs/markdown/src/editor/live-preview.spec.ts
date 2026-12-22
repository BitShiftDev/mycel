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
    // Markierungen (`Decoration.mark`, mit Klasse) blenden nichts aus.
    if (decoration.spec.widget === undefined && decoration.spec.class === undefined && to > from) {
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
    if (widget) {
      const value = widget.checked === undefined ? 'punkt' : String(widget.checked);
      result.push(`${state.doc.sliceString(from, to)}=${value}`);
    }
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

  it('lässt Klammern ohne Linkziel stehen, etwa im Kopf eines Callouts', () => {
    expect(hiddenText(stateOf('|\n> [!tip] Titel\n\n[nur Text]'))).toEqual(['> ']);
  });

  it('lässt Einbettungen bis zur Leseansicht unverändert', () => {
    expect(hiddenText(stateOf('|\n![[Bild.png]]'))).toEqual([]);
  });

  it('ersetzt Aufgaben-Markierungen durch Checkboxen', () => {
    const state = stateOf('- [ ] offen\n- [x] erledigt\n|');
    expect(widgets(state)).toEqual(['[ ]=false', '[x]=true']);
    expect(widgets(stateOf('- [|x] erledigt'))).toEqual([]);
  });

  it('blendet das Listenzeichen vor Aufgaben aus', () => {
    expect(hiddenText(stateOf('- [ ] offen\n* [x] erledigt\n|'))).toEqual(['- ', ' ', '* ', ' ']);
    // Eingerückt und nummeriert gilt dasselbe; der Einzug selbst verschwindet auch.
    expect(hiddenText(stateOf('- a\n  - [ ] b\n1. [ ] c\n|'))).toEqual([
      '  ',
      '- ',
      ' ',
      '1. ',
      ' ',
    ]);
    // Berührt der Cursor Zeichen oder Checkbox, steht die Zeile als Text da.
    expect(hiddenText(stateOf('-| [ ] offen'))).toEqual([]);
    expect(hiddenText(stateOf('- [ ]| offen'))).toEqual([]);
    expect(hiddenText(stateOf('- [ ] of|fen'))).toEqual(['- ', ' ']);
  });

  it('zeigt Punkte statt der Zeichen einer Aufzählung', () => {
    expect(widgets(stateOf('- eins\n* zwei\n+ drei\n|'))).toEqual([
      '- =punkt',
      '* =punkt',
      '+ =punkt',
    ]);
    expect(widgets(stateOf('-| eins'))).toEqual([]);
    expect(widgets(stateOf('- ei|ns'))).toEqual(['- =punkt']);
    // Nummerierte Listen behalten ihre Zahlen.
    expect(widgets(stateOf('1. eins\n|'))).toEqual([]);
  });

  describe('hängender Einzug von Listen', () => {
    /** Zeilennummer → Klassen und Stil der Listenzeilen. */
    function listLines(state: EditorState): Record<number, string> {
      const result: Record<number, string> = {};
      buildLivePreview(state).between(0, state.doc.length, (from, to, decoration) => {
        const cls = decoration.spec.class as string | undefined;
        if (from === to && cls?.includes('HyperMD-list-line')) {
          const style = decoration.spec.attributes?.style as string;
          result[state.doc.lineAt(from).number] = `${cls} | ${style}`;
        }
      });
      return result;
    }

    it('richtet Einträge nach der Verschachtelungstiefe aus, nicht nach dem Leerraum', () => {
      // Ob Tab oder Leerzeichen einrücken, zählt nur die Ebene.
      const state = stateOf('- a\n\t- b\n      - c\n|');
      const lines = listLines(state);
      expect(lines[1]).toContain('HyperMD-list-line-1 HyperMD-list-line-first');
      expect(lines[1]).toContain('--mycel-list-depth:1');
      expect(lines[2]).toContain('HyperMD-list-line-2 HyperMD-list-line-first');
      expect(lines[2]).toContain('--mycel-list-depth:2');
      expect(lines[3]).toContain('--mycel-list-depth:3');
      // Der Leerraum am Zeilenanfang ist ausgeblendet; die Zeilenklasse trägt den Einzug.
      expect(hiddenText(state)).toEqual(['\t', '      ']);
    });

    it('rückt Folgezeilen eines Absatzes ein, ohne die erste Zeile zurückzuziehen', () => {
      const state = stateOf('- erste Zeile\n  zweite Zeile\n  dritte\n|');
      const lines = listLines(state);
      expect(lines[1]).toContain('HyperMD-list-line-first');
      expect(lines[2]).toContain('HyperMD-list-line-1 |');
      expect(lines[2]).not.toContain('first');
      expect(lines[3]).not.toContain('first');
      expect(hiddenText(state)).toEqual(['  ', '  ']);
    });

    it('rückt Aufgaben ein und behält die Breite längerer Nummern', () => {
      const lines = listLines(stateOf('- [ ] Aufgabe\n  weiter\n\n10. zehn\n|'));
      expect(lines[1]).toContain('--mycel-list-ch:2');
      expect(lines[2]).toContain('--mycel-list-ch:2');
      // `10. ` sind vier Zeichen samt Leerzeichen.
      expect(lines[4]).toContain('--mycel-list-ch:4');
    });

    it('lässt Listen in Zitaten unverändert', () => {
      expect(listLines(stateOf('> - a\n>   b\n|'))).toEqual({});
    });

    it('hält die Breite des Zeichens, auch wenn der Cursor darin steht', () => {
      const raw = (text: string): string[] => {
        const result: string[] = [];
        const state = stateOf(text);
        buildLivePreview(state).between(0, state.doc.length, (from, to, decoration) => {
          if (decoration.spec.class === 'list-marker-raw') {
            result.push(state.doc.sliceString(from, to));
          }
        });
        return result;
      };
      expect(raw('1. eins\n|')).toEqual(['1. ']);
      expect(raw('-| eins')).toEqual(['- ']);
      expect(raw('- ei|ns')).toEqual([]);
    });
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

  it('blendet Zitatzeichen aus, außer in der Zeile mit dem Cursor', () => {
    expect(hiddenText(stateOf('|\n> eins\n>zwei\n>\n> drei'))).toEqual(['> ', '>', '>', '> ']);
    expect(hiddenText(stateOf('> ei|ns\n> zwei'))).toEqual(['> ']);
    expect(hiddenText(stateOf('|\n> ```\n> a > b\n> ```'))).toEqual(['> ', '> ', '> ']);
  });

  it('merkt sich bei Zitaten im Zitat die Tiefe', () => {
    const state = stateOf('|\n> außen\n>\n> > innen');
    expect(hiddenText(state)).toEqual(['> ', '>', '> ', '> ']);
    expect(lineClasses(state)).toEqual([
      '2:HyperMD-quote',
      '3:HyperMD-quote',
      '4:HyperMD-quote',
      '4:HyperMD-quote-nested',
    ]);
  });

  it('zeigt Trennlinien, bis der Cursor darin steht', () => {
    const state = stateOf('|Text\n\n---\n\n> ***');
    expect(hiddenText(state)).toEqual(['---', '> ', '***']);
    expect(lineClasses(state)).toEqual(['3:HyperMD-hr', '5:HyperMD-quote', '5:HyperMD-hr']);
    expect(hiddenText(stateOf('Text\n\n-|--'))).toEqual([]);
    // `---` direkt unter Text ist eine Überschrift, nach einem Listenzeichen bleibt es Text.
    expect(lineClasses(stateOf('|\nText\n---'))).not.toContain('3:HyperMD-hr');
    expect(hiddenText(stateOf('|\n- ***'))).not.toContain('***');
  });

  it('wertet Markup in Codeblöcken nicht aus', () => {
    expect(hiddenText(stateOf('```\n**nicht fett**\n```\n|'))).toEqual([]);
  });
});
