import {
  ensureSyntaxTree,
  foldEffect,
  foldedRanges,
  syntaxTree,
  unfoldEffect,
} from '@codemirror/language';
import type { EditorState, Extension, Range, StateEffect } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

// Pfeile und Befehle des Faltens, als eigener Chunk geladen (`loadFoldCommands` in folding.ts).
// Nicht aus dem Barrel von @mycel/markdown exportieren: Ein statischer Weg holte die Datei ins
// Startbundle zurück.

/** Was eine Zeile zuklappen kann: vom Ende ihrer Zeile bis zum Ende des Abschnitts (Offsets). */
export interface FoldableRange {
  readonly from: number;
  readonly to: number;
  /** Wo der Pfeil steht: Anfang der Überschrift bzw. des Listenzeichens. */
  readonly anchor: number;
}

const HEADING = /^(?:ATX|Setext)Heading([1-6])$/;

/** Wie lange `foldAllSections` höchstens auf den Parser wartet, bevor es mit dem Stand faltet. */
const PARSE_BUDGET_MS = 200;

function headingLevel(node: SyntaxNode): number | null {
  const match = HEADING.exec(node.name);
  return match ? Number(match[1]) : null;
}

/** Ende des Abschnitts unter einer Überschrift: bis vor die nächste gleicher oder höherer Ebene. */
function sectionEnd(heading: SyntaxNode, level: number): number {
  let last = heading;
  for (let next = heading.nextSibling; next; next = next.nextSibling) {
    const other = headingLevel(next);
    if (other !== null && other <= level) break;
    last = next;
  }
  return last.to;
}

/** Leere Zeilen am Ende bleiben sichtbar, damit der Abstand zum nächsten Abschnitt bleibt. */
function trimEnd(state: EditorState, from: number, to: number): number {
  let end = Math.min(to, state.doc.length);
  while (end > from) {
    const line = state.doc.lineAt(end);
    if (line.text.trim() !== '' || line.from <= from) break;
    end = line.from - 1;
  }
  return state.doc.lineAt(Math.max(end, from)).to;
}

/**
 * Der Bereich, den die Zeile `lineNumber` (ab 1) zuklappen kann, oder `null`. Falten lassen sich
 * Überschriften auf oberster Ebene (bis zur nächsten Überschrift gleicher oder höherer Ebene) und
 * Listenpunkte mit Unterpunkten oder Folgezeilen, wie es die Einstellungen „Überschriften falten“
 * und „Einrückung falten“ im Vorbild beschreiben. Absätze, Codeblöcke und Zitate nicht: Die
 * Sprache von CodeMirror bietet sie an, aber ein Pfeil an jedem Absatz lenkt nur ab.
 */
export function foldableAt(state: EditorState, lineNumber: number): FoldableRange | null {
  if (lineNumber < 1 || lineNumber > state.doc.lines) return null;
  const line = state.doc.line(lineNumber);
  let found: FoldableRange | null = null;
  syntaxTree(state).iterate({
    from: line.from,
    to: line.to,
    enter: (ref) => {
      const name = ref.name;
      if (name === 'Document' || name === 'BulletList' || name === 'OrderedList') return undefined;
      const node = ref.node;
      const level = headingLevel(node);
      if (level !== null) {
        if (node.parent?.name !== 'Document' || state.doc.lineAt(node.from).number !== lineNumber) {
          return false;
        }
        const start = state.doc.lineAt(node.to).to;
        const end = trimEnd(state, start, sectionEnd(node, level));
        if (end > start) found = { from: start, to: end, anchor: node.from };
        return false;
      }
      // Alles andere (Absätze, Zitate, Code) faltet nicht und enthält keine Listen dieser Zeile,
      // die sich falten ließen; Listen in Zitaten bleiben, wie sie sind.
      if (name !== 'ListItem') return false;
      // Ein Punkt, der weiter oben beginnt, kann einen Unterpunkt enthalten, der hier beginnt.
      if (state.doc.lineAt(node.from).number !== lineNumber) return undefined;
      const mark = node.getChild('ListMark');
      if (!mark || !/^[ \t]*$/.test(state.doc.sliceString(line.from, mark.from))) return false;
      const end = trimEnd(state, line.to, node.to);
      // Der innerste Listenpunkt, der auf dieser Zeile beginnt, gewinnt.
      found = end > line.to ? { from: line.to, to: end, anchor: mark.from } : null;
      return undefined;
    },
  });
  return found;
}

/** Ob in dieser Zeile ein zugeklappter Bereich beginnt; liefert ihn. */
function foldedAt(state: EditorState, lineNumber: number): { from: number; to: number } | null {
  const line = state.doc.line(lineNumber);
  let result: { from: number; to: number } | null = null;
  foldedRanges(state).between(line.to, line.to, (from, to) => {
    if (from === line.to) result = { from, to };
  });
  return result;
}

/**
 * Klappt den Abschnitt um den Cursor zu oder, wenn er in dieser Zeile zugeklappt ist, auf. Der
 * Abschnitt ist der nächste über dem Cursor, der ihn enthält: erst der Listenpunkt, dann die
 * Überschrift.
 */
export function toggleFoldAtCursor(view: EditorView): boolean {
  const { state } = view;
  const head = state.selection.main.head;
  const cursorLine = state.doc.lineAt(head).number;
  const folded = foldedAt(state, cursorLine);
  if (folded) {
    view.dispatch({ effects: unfoldEffect.of(folded) });
    return true;
  }
  for (let number = cursorLine; number >= 1; number--) {
    const range = foldableAt(state, number);
    if (!range || (number !== cursorLine && range.to < head)) continue;
    view.dispatch({ effects: foldEffect.of({ from: range.from, to: range.to }) });
    return true;
  }
  return false;
}

/** Klappt die Abschnitte der Zeile `lineNumber` (ab 1) zu oder auf; für den Pfeil. */
export function toggleFoldAtLine(view: EditorView, lineNumber: number): boolean {
  const folded = foldedAt(view.state, lineNumber);
  if (folded) {
    view.dispatch({ effects: unfoldEffect.of(folded) });
    return true;
  }
  const range = foldableAt(view.state, lineNumber);
  if (!range) return false;
  view.dispatch({ effects: foldEffect.of({ from: range.from, to: range.to }) });
  return true;
}

/**
 * Klappt alle äußersten Abschnitte zu: Überschriften und Listen, die nicht schon in einem
 * anderen stecken. Innere bleiben offen, damit man Schritt für Schritt aufklappen kann.
 */
export function foldAllSections(view: EditorView): boolean {
  const state = view.state;
  // Bei langen Notizen ist der Baum noch nicht fertig; kurz warten, sonst mit dem Stand falten.
  ensureSyntaxTree(state, state.doc.length, PARSE_BUDGET_MS);
  const effects: StateEffect<unknown>[] = [];
  for (let number = 1; number <= state.doc.lines; number++) {
    const range = foldableAt(state, number);
    if (!range) continue;
    if (!foldedAt(state, number)) effects.push(foldEffect.of({ from: range.from, to: range.to }));
    number = state.doc.lineAt(range.to).number;
  }
  if (effects.length === 0) return false;
  view.dispatch({ effects });
  return true;
}

/** Klappt alles auf. */
export function unfoldAllSections(view: EditorView): boolean {
  const effects: StateEffect<unknown>[] = [];
  foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
    effects.push(unfoldEffect.of({ from, to }));
  });
  if (effects.length === 0) return false;
  view.dispatch({ effects });
  return true;
}

/** Pfeil vor Überschriften und Listenpunkten, die sich falten lassen. */
class FoldIndicator extends WidgetType {
  constructor(readonly folded: boolean) {
    super();
  }

  override eq(other: FoldIndicator): boolean {
    return other.folded === this.folded;
  }

  override toDOM(view: EditorView): HTMLElement {
    const document = view.dom.ownerDocument;
    const wrapper = document.createElement('span');
    wrapper.className = 'cm-fold-indicator';
    wrapper.contentEditable = 'false';
    // Für Screenreader zählt der Text der Zeile; Auf- und Zuklappen gibt es als Befehl.
    wrapper.setAttribute('aria-hidden', 'true');
    const indicator = document.createElement('span');
    indicator.className = `collapse-indicator collapse-icon${this.folded ? ' is-collapsed' : ''}`;
    wrapper.append(indicator);
    return wrapper;
  }

  /** Klicks gehen an den Editor, damit `mousedown` unten sie bekommt. */
  override ignoreEvent(): boolean {
    return false;
  }
}

const openIndicator = Decoration.widget({ widget: new FoldIndicator(false), side: -1 });
const foldedIndicator = Decoration.widget({ widget: new FoldIndicator(true), side: -1 });
/** Die Zeile mit einem zugeklappten Bereich, damit Themes und der Pfeil sie erkennen. */
const foldedLine = Decoration.line({ class: 'is-folded' });

/** Pfeile für die sichtbaren Zeilen; eine reine Funktion des Zustands, damit sie testbar ist. */
export function buildFoldIndicators(
  state: EditorState,
  ranges: readonly { from: number; to: number }[],
): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  for (const { from, to } of ranges) {
    const first = state.doc.lineAt(from).number;
    const last = state.doc.lineAt(to).number;
    for (let number = first; number <= last; number++) {
      const range = foldableAt(state, number);
      if (!range) continue;
      const folded = foldedAt(state, number) !== null;
      if (folded) decorations.push(foldedLine.range(state.doc.line(number).from));
      decorations.push((folded ? foldedIndicator : openIndicator).range(range.anchor));
    }
  }
  return Decoration.set(decorations, true);
}

const indicatorPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildFoldIndicators(view.state, view.visibleRanges);
    }

    update(update: ViewUpdate): void {
      if (
        update.docChanged ||
        update.viewportChanged ||
        foldedRanges(update.startState) !== foldedRanges(update.state) ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = buildFoldIndicators(update.state, update.view.visibleRanges);
      }
    }
  },
  {
    decorations: (plugin) => plugin.decorations,
    eventHandlers: {
      mousedown(event, view) {
        const target = event.target as HTMLElement | null;
        const indicator = target?.closest?.('.cm-fold-indicator');
        if (!indicator || event.button !== 0) return false;
        event.preventDefault();
        return toggleFoldAtLine(view, view.state.doc.lineAt(view.posAtDOM(indicator)).number);
      },
    },
  },
);

/** Die Pfeile als Erweiterung; `folding()` hängt sie ein, sobald der Chunk geladen ist. */
export function foldIndicators(): Extension {
  return indicatorPlugin;
}
