import { codeFolding, foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language';
import { Compartment, type EditorState, type Extension, type StateEffect } from '@codemirror/state';
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { t } from '@mycel/i18n';

/**
 * Ein zugeklappter Bereich in Zeilen ab 0: `from` ist die Zeile, die stehen bleibt (Überschrift
 * oder Listenpunkt), `to` die letzte verborgene Zeile. Das Format ist das, das Plugins über
 * `getFoldInfo()` und `app.foldManager` lesen und schreiben (Bauplan 6.2, Stufe 3).
 */
export interface FoldRange {
  readonly from: number;
  readonly to: number;
}

/** Alle zugeklappten Bereiche einer Notiz und ihre Zeilenzahl, an der sich alte Angaben erkennen. */
export interface FoldInfo {
  readonly folds: readonly FoldRange[];
  readonly lines: number;
}

/** Die zugeklappten Bereiche als Zeilen, wie Plugins sie mit `getFoldInfo()` bekommen. */
export function foldInfoOf(state: EditorState): FoldInfo {
  const folds: FoldRange[] = [];
  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    folds.push({ from: state.doc.lineAt(from).number - 1, to: state.doc.lineAt(to).number - 1 });
  });
  return { folds, lines: state.doc.lines };
}

/**
 * Effekte, die genau die Bereiche aus `info` zuklappen und alle anderen aufklappen
 * (`applyFoldInfo`). Zeilen außerhalb des Texts fallen weg; ob die Bereiche zu einer Überschrift
 * passen, prüft Mycel nicht, Plugins falten auch eigene Abschnitte. `lines` prüft der Aufrufer.
 */
export function foldInfoEffects(state: EditorState, info: FoldInfo): StateEffect<unknown>[] {
  const effects: StateEffect<unknown>[] = [];
  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    effects.push(unfoldEffect.of({ from, to }));
  });
  const lines = state.doc.lines;
  for (const fold of info.folds) {
    if (!Number.isInteger(fold.from) || !Number.isInteger(fold.to)) continue;
    if (fold.from < 0 || fold.to <= fold.from || fold.from >= lines) continue;
    const from = state.doc.line(fold.from + 1).to;
    const to = state.doc.line(Math.min(fold.to, lines - 1) + 1).to;
    if (to > from) effects.push(foldEffect.of({ from, to }));
  }
  return effects;
}

/** Ob die Änderung Bereiche auf- oder zugeklappt hat (für das Speichern der Faltung). */
export function foldsChanged(update: ViewUpdate): boolean {
  return update.transactions.some((transaction) =>
    transaction.effects.some((effect) => effect.is(foldEffect) || effect.is(unfoldEffect)),
  );
}

/** Zahl der verborgenen Zeilen, für den Platzhalter. */
function hiddenLines(state: EditorState, range: { from: number; to: number }): number {
  return state.doc.lineAt(range.to).number - state.doc.lineAt(range.from).number;
}

/**
 * Platzhalter am Ende der zugeklappten Zeile. Weicht vom Vorbild ab, mit Absicht: Er nennt die
 * Zahl der verborgenen Zeilen, statt nur „…“ zu zeigen, damit man sieht, wie viel darunter liegt.
 */
function placeholderDOM(view: EditorView, onclick: (event: Event) => void, count: unknown) {
  const element = view.dom.ownerDocument.createElement('span');
  const lines = typeof count === 'number' ? count : 0;
  element.className = 'cm-foldPlaceholder mycel-fold-placeholder';
  element.textContent = t('editor.foldedLines', { count: lines });
  element.setAttribute('aria-label', t('panes.expand'));
  element.onclick = onclick;
  return element;
}

type FoldModule = typeof import('./fold-indicators');

let loaded: FoldModule | null = null;
let loading: Promise<FoldModule> | null = null;

/**
 * Pfeile und Befehle (Zuklappen am Cursor, alles zu, alles auf) laden beim ersten Editor nach;
 * sie gehören nicht ins Startbundle. Im Startbundle bleibt nur, was eine Notiz beim Öffnen
 * zuklappt: der Zustand von CodeMirror, der Platzhalter und {@link foldInfoEffects}.
 */
export function loadFoldCommands(): Promise<FoldModule> {
  loading ??= import('./fold-indicators').then((module) => (loaded = module));
  return loading;
}

/**
 * Falten im Markdown-Editor: ein Pfeil vor Überschriften und Listenpunkten mit Inhalt (beim
 * Überfahren sichtbar, zugeklappt immer), ein Platzhalter mit der Zahl der verborgenen Zeilen und
 * der Zustand von CodeMirror (`foldState`). Gespeichert wird die Faltung von der View, nicht hier.
 * Bis der Chunk mit den Pfeilen geladen ist (Millisekunden), fehlen nur die Pfeile.
 */
export function folding(): Extension {
  const state = codeFolding({ placeholderDOM, preparePlaceholder: hiddenLines });
  if (loaded) return [state, loaded.foldIndicators()];
  const slot = new Compartment();
  return [
    state,
    slot.of([]),
    ViewPlugin.define((view) => {
      let destroyed = false;
      loadFoldCommands().then(
        (module) => {
          if (!destroyed) view.dispatch({ effects: slot.reconfigure(module.foldIndicators()) });
        },
        (error: unknown) => console.error('Falten konnte nicht geladen werden:', error),
      );
      return {
        destroy: () => {
          destroyed = true;
        },
      };
    }),
  ];
}
