// @vitest-environment jsdom
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mycelMarkdownLanguage } from './markdown-language';
import {
  buildSpellcheckExclusions,
  isSpellcheckEnabled,
  setSpellcheck,
  setSpellcheckEverywhere,
  spellcheck,
} from './spellcheck';

function stateOf(doc: string): EditorState {
  const state = EditorState.create({ doc, extensions: mycelMarkdownLanguage() });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state;
}

/** Vom Prüfen ausgenommene Textstücke in Dokumentreihenfolge. */
function excluded(doc: string): string[] {
  const state = stateOf(doc);
  const result: string[] = [];
  buildSpellcheckExclusions(state).between(0, state.doc.length, (from, to, decoration) => {
    expect(decoration.spec.attributes).toEqual({ spellcheck: 'false' });
    result.push(state.doc.sliceString(from, to));
  });
  return result;
}

describe('buildSpellcheckExclusions', () => {
  it('lässt normalen Text unmarkiert', () => {
    expect(excluded('Nur gewöhnlicher Text, auch mit *Betonung*\n\n# Titel\n\n> Zitat')).toEqual(
      [],
    );
  });

  it('nimmt Inline-Code aus', () => {
    expect(excluded('Der Befehl `npm run chek` läuft')).toEqual(['`npm run chek`']);
  });

  it('nimmt Codeblöcke aus, auch ohne Sprache', () => {
    expect(excluded('Text\n\n```ts\nconst fehlr = 1;\n```\n\nEnde')).toEqual([
      '```ts\nconst fehlr = 1;\n```',
    ]);
    expect(excluded('Text\n\n    eingerückter fehlr\n\nEnde')).toEqual(['eingerückter fehlr']);
  });

  it('nimmt das Frontmatter aus', () => {
    expect(excluded('---\ntitel: Beispiel\ntags: [aaa]\n---\n\nText')).toEqual([
      '---\ntitel: Beispiel\ntags: [aaa]\n---',
    ]);
  });

  it('nimmt Wiki-Link-Ziele aus, aber nicht den Anzeigetext', () => {
    expect(excluded('Siehe [[Notzi#Absatz]] hier')).toEqual(['[[Notzi#Absatz]]']);
    expect(excluded('Siehe [[Notzi#Absatz|Anzeigetext]] hier')).toEqual(['[[Notzi#Absatz|', ']]']);
  });

  it('nimmt Einbettungen aus, aber nicht ihren Anzeigetext', () => {
    expect(excluded('![[bild.png]]')).toEqual(['![[bild.png]]']);
    expect(excluded('![[bild.png|Beschriftng]]')).toEqual(['![[bild.png|', ']]']);
  });

  it('nimmt Link-Ziele aus, aber nicht den Linktext', () => {
    expect(excluded('Ein [Linktext](https://example.com/seite) hier')).toEqual([
      'https://example.com/seite',
    ]);
    expect(excluded('Ein ![Alternativtext](bild/foto.png) hier')).toEqual(['bild/foto.png']);
  });

  it('nimmt freie Adressen aus', () => {
    expect(excluded('Mehr auf https://example.com/abc und <https://example.org> dort')).toEqual([
      'https://example.com/abc',
      'https://example.org',
    ]);
  });

  it('nimmt Formeln aus', () => {
    expect(excluded('Es gilt $x^2 + yz$ im Satz')).toEqual(['$x^2 + yz$']);
    expect(excluded('Davor\n\n$$\n\\frac{abc}{def}\n$$\n\nDanach')).toEqual([
      '$$\n\\frac{abc}{def}\n$$',
    ]);
  });

  it('nimmt Tags aus', () => {
    expect(excluded('Ein Satz #projekt/mycl und weiter')).toEqual(['#projekt/mycl']);
  });

  it('nimmt Fußnotenverweise aus', () => {
    expect(excluded('Satz[^notiz] hier')).toEqual(['[^notiz]']);
  });

  it('nimmt HTML-Tags aus, nicht ihren Inhalt', () => {
    expect(excluded('Ein <span class="abc">Inhalt</span> hier')).toEqual([
      '<span class="abc">',
      '</span>',
    ]);
  });

  it('prüft Kommentare weiter, weil sie Prosa des Autors sind', () => {
    expect(excluded('Text %%Notiz an mich%% weiter')).toEqual([]);
  });

  it('begrenzt sich auf die übergebenen Bereiche', () => {
    const doc = '`eins` und danach viel Text und `zwei`';
    const state = stateOf(doc);
    const found: string[] = [];
    buildSpellcheckExclusions(state, [{ from: 0, to: 8 }]).between(0, doc.length, (from, to) => {
      found.push(doc.slice(from, to));
    });
    expect(found).toEqual(['`eins`']);
  });
});

describe('spellcheck', () => {
  function viewOf(extension: ReturnType<typeof spellcheck>): EditorView {
    return new EditorView({
      state: EditorState.create({
        doc: 'Text',
        extensions: [mycelMarkdownLanguage(), extension],
      }),
    });
  }

  it('setzt spellcheck am Inhalt standardmäßig auf true', () => {
    const view = viewOf(spellcheck());
    expect(view.contentDOM.getAttribute('spellcheck')).toBe('true');
    expect(view.contentDOM.getAttribute('autocorrect')).toBe('off');
    expect(isSpellcheckEnabled(view.state)).toBe(true);
    view.destroy();
  });

  it('lässt sich beim Anlegen und zur Laufzeit umschalten', () => {
    const view = viewOf(spellcheck(false));
    expect(view.contentDOM.getAttribute('spellcheck')).toBe('false');
    expect(isSpellcheckEnabled(view.state)).toBe(false);

    setSpellcheck(view, true);
    expect(view.contentDOM.getAttribute('spellcheck')).toBe('true');
    expect(isSpellcheckEnabled(view.state)).toBe(true);

    setSpellcheck(view, false);
    expect(view.contentDOM.getAttribute('spellcheck')).toBe('false');
    view.destroy();
  });

  it('meldet ohne die Erweiterung „aus“', () => {
    expect(isSpellcheckEnabled(stateOf('Text'))).toBe(false);
  });
});

describe('setSpellcheckEverywhere', () => {
  const views: EditorView[] = [];
  function open(extension: ReturnType<typeof spellcheck>): EditorView {
    const view = new EditorView({
      state: EditorState.create({
        doc: 'Text',
        extensions: [mycelMarkdownLanguage(), extension],
      }),
    });
    views.push(view);
    return view;
  }

  afterEach(() => {
    for (const view of views.splice(0)) view.destroy();
    setSpellcheckEverywhere(true);
  });

  it('legt jeden offenen Editor um, auch einen mit abweichendem Anfangszustand', () => {
    const first = open(spellcheck());
    const second = open(spellcheck(false));
    setSpellcheckEverywhere(false);
    expect(isSpellcheckEnabled(first.state)).toBe(false);
    expect(isSpellcheckEnabled(second.state)).toBe(false);
    setSpellcheckEverywhere(true);
    expect(isSpellcheckEnabled(first.state)).toBe(true);
    expect(isSpellcheckEnabled(second.state)).toBe(true);
    expect(first.contentDOM.getAttribute('spellcheck')).toBe('true');
  });

  it('gibt neuen Editoren den zuletzt gesetzten Stand mit', () => {
    setSpellcheckEverywhere(false);
    const later = open(spellcheck());
    expect(isSpellcheckEnabled(later.state)).toBe(false);
    expect(later.contentDOM.getAttribute('spellcheck')).toBe('false');
  });

  it('lässt geschlossene Editoren in Ruhe', () => {
    const closed = open(spellcheck());
    const dispatch = vi.spyOn(closed, 'dispatch');
    closed.destroy();
    setSpellcheckEverywhere(false);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
