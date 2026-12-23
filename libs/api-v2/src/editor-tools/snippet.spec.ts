import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { run, stateOf } from './marked-text.testing';
import { isBlockSnippet, isSnippetSet, snippetChange, type SnippetText } from './snippet';

const key: SnippetText = { before: '<kbd>', after: '</kbd>' };
const callout: SnippetText = { before: '> [!note] Hinweis\n> ', after: '' };
const details: SnippetText = { before: '<details>\n', after: '\n</details>' };

const apply = (marked: string, snippet: SnippetText) =>
  run(marked, (state) => snippetChange(state, snippet));

describe('snippetChange', () => {
  it('setzt den Text um die Auswahl und nimmt ihn zurück', () => {
    expect(apply('Drücke ‹Strg›.', key)).toBe('Drücke <kbd>‹Strg›</kbd>.');
    expect(apply('Drücke <kbd>‹Strg›</kbd>.', key)).toBe('Drücke ‹Strg›.');
    expect(apply('Drücke ‹<kbd>Strg</kbd>›.', key)).toBe('Drücke ‹Strg›.');
  });

  it('setzt den Cursor zwischen beide Teile', () => {
    expect(apply('Drücke |.', key)).toBe('Drücke <kbd>|</kbd>.');
    expect(apply('Drücke <kbd>|</kbd>.', key)).toBe('Drücke |.');
  });

  it('lässt Leerraum am Rand der Auswahl draußen', () => {
    expect(apply('Drücke‹ Strg ›jetzt', key)).toBe('Drücke <kbd>‹Strg›</kbd> jetzt');
  });

  it('fügt mit nur einer Seite jedes Mal ein', () => {
    const greeting = { before: 'Viele Grüße', after: '' };
    expect(apply('Viele Grüße|', greeting)).toBe('Viele GrüßeViele Grüße|');
    expect(isSnippetSet(stateOf('Viele Grüße|'), greeting)).toBe(false);
  });

  it('gibt mehrzeiligen Bausteinen eigene Zeilen', () => {
    expect(apply('|', callout)).toBe('> [!note] Hinweis\n> |\n');
    expect(apply('Te|xt\nweiter', callout)).toBe('Text\n\n> [!note] Hinweis\n> |\n\n\nweiter');
    expect(apply('Text\n‹Wichtig›\nweiter', callout)).toBe(
      'Text\n\n> [!note] Hinweis\n> ‹Wichtig›\n\nweiter',
    );
    expect(apply('Das ist ‹wichtig› hier', details)).toBe(
      'Das ist \n\n<details>\n‹wichtig›\n</details>\n\n hier',
    );
  });

  it('setzt im Zitat das Zeichen vor jede Zeile und nimmt es mit zurück', () => {
    expect(apply('‹Eins\n\nZwei\n›', callout)).toBe('> [!note] Hinweis\n> ‹Eins\n> \n> Zwei›\n');
    const quoted = { before: '<div>\n> ', after: '\n</div>' };
    const set = apply('‹Eins\nZwei›', quoted);
    expect(set).toBe('<div>\n> ‹Eins\n> Zwei›\n</div>');
    expect(apply(set, quoted)).toBe('‹Eins\nZwei›');
  });

  it('bleibt in Formeln und Code an Ort und Stelle', () => {
    const matrix = { before: '\\begin{pmatrix}\n', after: '\n\\end{pmatrix}' };
    expect(apply('$$\nA = |\n$$', matrix)).toBe('$$\nA = \\begin{pmatrix}\n|\n\\end{pmatrix}\n$$');
  });

  it('macht aus --- am Anfang der Notiz keine Eigenschaften', () => {
    expect(apply('|', { before: '---\n', after: '' })).toBe('\n---\n|\n');
  });

  it('wirkt an jedem Cursor, der erste entscheidet über das Zurücknehmen', () => {
    const state = EditorState.create({
      doc: 'eins <kbd>zwei</kbd>',
      selection: EditorSelection.create(
        [EditorSelection.range(0, 4), EditorSelection.range(10, 14)],
        1,
      ),
      extensions: [EditorState.allowMultipleSelections.of(true)],
    });
    const { newDoc } = state.update(snippetChange(state, key));
    expect(newDoc.toString()).toBe('eins zwei');
  });
});

describe('isBlockSnippet', () => {
  it('erkennt mehrere Zeilen und Zitate', () => {
    expect(isBlockSnippet(key)).toBe(false);
    expect(isBlockSnippet(callout)).toBe(true);
    expect(isBlockSnippet({ before: '> ', after: '' })).toBe(true);
    expect(isBlockSnippet({ before: '', after: '\n' })).toBe(true);
  });
});
