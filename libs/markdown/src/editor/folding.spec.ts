// @vitest-environment jsdom
import { ensureSyntaxTree, foldedRanges } from '@codemirror/language';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildFoldIndicators,
  foldableAt,
  foldAllSections,
  foldIndicators,
  toggleFoldAtCursor,
  toggleFoldAtLine,
  unfoldAllSections,
} from './fold-indicators';
import { folding, foldInfoEffects, foldInfoOf, loadFoldCommands } from './folding';
import { mycelMarkdownLanguage } from './markdown-language';

function stateOf(doc: string, cursor = 0): EditorState {
  const state = EditorState.create({
    doc,
    selection: EditorSelection.cursor(cursor),
    extensions: [mycelMarkdownLanguage(), folding(), foldIndicators()],
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state;
}

/** Der faltbare Bereich der Zeile als Zeilennummern (ab 1), `null` ohne. */
function linesOf(state: EditorState, line: number): [number, number] | null {
  const range = foldableAt(state, line);
  if (!range) return null;
  return [state.doc.lineAt(range.from).number, state.doc.lineAt(range.to).number];
}

const views: EditorView[] = [];

function viewOf(doc: string, cursor = 0): EditorView {
  const view = new EditorView({ state: stateOf(doc, cursor), parent: document.body });
  views.push(view);
  return view;
}

/** Zugeklappte Bereiche als Zeilennummern (ab 1). */
function folded(view: EditorView): string[] {
  const result: string[] = [];
  const { state } = view;
  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    result.push(`${state.doc.lineAt(from).number}-${state.doc.lineAt(to).number}`);
  });
  return result;
}

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});

const NOTE = [
  '# Eins', // 1
  'Text', // 2
  '## Zwei', // 3
  '- Punkt', // 4
  '  - Unterpunkt', // 5
  '- Einzeln', // 6
  '', // 7
  '# Drei', // 8
  'Ende', // 9
].join('\n');

describe('foldableAt', () => {
  it('faltet eine Überschrift bis vor die nächste gleicher oder höherer Ebene', () => {
    const state = stateOf(NOTE);
    expect(linesOf(state, 1)).toEqual([1, 6]);
    expect(linesOf(state, 3)).toEqual([3, 6]);
    expect(linesOf(state, 8)).toEqual([8, 9]);
  });

  it('lässt leere Zeilen am Ende des Abschnitts stehen', () => {
    const state = stateOf('# A\nText\n\n\n# B');
    expect(linesOf(state, 1)).toEqual([1, 2]);
  });

  it('faltet Listenpunkte mit Unterpunkten, aber keine ohne', () => {
    const state = stateOf(NOTE);
    expect(linesOf(state, 4)).toEqual([4, 5]);
    expect(linesOf(state, 5)).toBeNull();
    expect(linesOf(state, 6)).toBeNull();
  });

  it('faltet einen Listenpunkt mit Folgezeile', () => {
    expect(linesOf(stateOf('- erste\n  weiter'), 1)).toEqual([1, 2]);
  });

  it('übergeht Absätze, Codeblöcke, Zitate und leere Überschriften', () => {
    const state = stateOf('Absatz\nzwei Zeilen\n```\na\nb\n```\n> - a\n>   - b\n# Leer');
    for (let line = 1; line <= state.doc.lines; line++) expect(linesOf(state, line)).toBeNull();
  });

  it('kennt keine Überschriften in Codeblöcken und Frontmatter', () => {
    const state = stateOf('---\n# kein: Titel\n---\n```\n# auch nicht\nx\n```');
    for (let line = 1; line <= state.doc.lines; line++) expect(linesOf(state, line)).toBeNull();
  });

  it('setzt den Pfeil an Überschrift und Listenzeichen', () => {
    const state = stateOf('# A\nx\n  - P\n    - Q');
    expect(foldableAt(state, 1)?.anchor).toBe(0);
    expect(foldableAt(state, 3)?.anchor).toBe(state.doc.line(3).from + 2);
  });
});

describe('Fold-Info', () => {
  it('liest zugeklappte Bereiche als Zeilen ab 0', () => {
    const view = viewOf(NOTE);
    toggleFoldAtLine(view, 3);
    toggleFoldAtLine(view, 8);
    expect(foldInfoOf(view.state)).toEqual({
      folds: [
        { from: 2, to: 5 },
        { from: 7, to: 8 },
      ],
      lines: 9,
    });
  });

  it('setzt genau die angegebenen Bereiche und klappt andere auf', () => {
    const view = viewOf(NOTE);
    toggleFoldAtLine(view, 1);
    view.dispatch({
      effects: foldInfoEffects(view.state, { folds: [{ from: 3, to: 4 }], lines: 9 }),
    });
    expect(folded(view)).toEqual(['4-5']);
  });

  it('verwirft Bereiche außerhalb des Texts und kürzt ihr Ende', () => {
    const view = viewOf(NOTE);
    view.dispatch({
      effects: foldInfoEffects(view.state, {
        folds: [
          { from: 7, to: 99 },
          { from: 20, to: 30 },
          { from: 4, to: 4 },
          { from: -1, to: 2 },
          { from: 1.5, to: 3 },
        ],
        lines: 9,
      }),
    });
    expect(folded(view)).toEqual(['8-9']);
  });
});

describe('Befehle', () => {
  it('klappt den Abschnitt um den Cursor zu und in seiner Zeile wieder auf', () => {
    const view = viewOf(NOTE, NOTE.indexOf('Unterpunkt'));
    expect(toggleFoldAtCursor(view)).toBe(true);
    expect(folded(view)).toEqual(['4-5']);
    view.dispatch({ selection: { anchor: view.state.doc.line(4).from } });
    toggleFoldAtCursor(view);
    expect(folded(view)).toEqual([]);
  });

  it('nimmt die Überschrift, wenn kein Listenpunkt den Cursor enthält', () => {
    const view = viewOf(NOTE, NOTE.indexOf('Text'));
    toggleFoldAtCursor(view);
    expect(folded(view)).toEqual(['1-6']);
  });

  it('klappt alle äußersten Abschnitte zu und alles wieder auf', () => {
    const view = viewOf(NOTE);
    expect(foldAllSections(view)).toBe(true);
    expect(folded(view)).toEqual(['1-6', '8-9']);
    expect(foldAllSections(view)).toBe(false);
    expect(unfoldAllSections(view)).toBe(true);
    expect(folded(view)).toEqual([]);
  });

  it('meldet, wenn es nichts zu falten gibt', () => {
    const view = viewOf('nur Text');
    expect(toggleFoldAtCursor(view)).toBe(false);
    expect(toggleFoldAtLine(view, 1)).toBe(false);
    expect(unfoldAllSections(view)).toBe(false);
  });
});

describe('Pfeile und Platzhalter', () => {
  it('zeigt Pfeile nur an faltbaren Zeilen und markiert zugeklappte', () => {
    const view = viewOf(NOTE);
    toggleFoldAtLine(view, 8);
    const marks: string[] = [];
    const { state } = view;
    buildFoldIndicators(state, [{ from: 0, to: state.doc.length }]).between(
      0,
      state.doc.length,
      (from, _to, decoration) => {
        const widget = decoration.spec.widget as { folded?: boolean } | undefined;
        const line = state.doc.lineAt(from).number;
        marks.push(widget ? `${line}:${widget.folded ? 'zu' : 'offen'}` : `${line}:Zeile`);
      },
    );
    expect(marks).toEqual(['1:offen', '3:offen', '4:offen', '8:Zeile', '8:zu']);
  });

  it('zeigt die Zahl der verborgenen Zeilen und klappt per Klick auf', () => {
    const view = viewOf(NOTE);
    toggleFoldAtLine(view, 1);
    const placeholder = view.dom.querySelector<HTMLElement>('.mycel-fold-placeholder');
    expect(placeholder?.textContent).toBe('… 5 Zeilen');
    placeholder?.click();
    expect(folded(view)).toEqual([]);
  });

  it('klappt per Klick auf den Pfeil', () => {
    const view = viewOf(NOTE);
    const indicator = view.dom.querySelector('.cm-fold-indicator');
    indicator?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    expect(folded(view)).toEqual(['1-6']);
    expect(view.dom.querySelector('.collapse-indicator.is-collapsed')).not.toBeNull();
  });
});

describe('Nachladen', () => {
  it('lädt Pfeile und Befehle als eigenes Modul und hängt die Pfeile danach ein', async () => {
    const module = await loadFoldCommands();
    expect(module.toggleFoldAtCursor).toBe(toggleFoldAtCursor);
    const view = new EditorView({
      state: EditorState.create({ doc: NOTE, extensions: [mycelMarkdownLanguage(), folding()] }),
      parent: document.body,
    });
    views.push(view);
    await Promise.resolve();
    expect(view.dom.querySelector('.cm-fold-indicator')).not.toBeNull();
  });
});
