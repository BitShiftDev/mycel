import { t } from '@mycel/i18n';
import { indentLess, indentMore } from '@codemirror/commands';
import { EditorSelection, type ChangeSpec, type EditorState, type Line } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/** Auszeichnungen für {@link toggleFormatting}, benannt wie in den Aufrufen der Plugins. */
export type MarkdownFormatting =
  'bold' | 'italic' | 'strikethrough' | 'highlight' | 'code' | 'math' | 'comment';

const MARKS: Readonly<Record<MarkdownFormatting, string>> = {
  bold: '**',
  italic: '*',
  strikethrough: '~~',
  highlight: '==',
  code: '`',
  math: '$',
  comment: '%%',
};

/** Wie oft `char` in `text` von `start` aus in Richtung `step` hintereinander steht. */
function runLength(text: string, start: number, step: 1 | -1, char: string): number {
  let count = 0;
  for (let at = start; text[at] === char; at += step) count++;
  return count;
}

/**
 * Ob ein Lauf aus `run` gleichen Zeichen die Auszeichnung `mark` enthält. Bei Sternen heißt einer
 * kursiv, zwei fett und drei beides; `**` allein ist also nicht kursiv.
 */
function carries(run: number, mark: string): boolean {
  if (mark === '*') return run === 1 || run === 3;
  return run >= mark.length;
}

/**
 * Setzt die Auszeichnung um jede Auswahl oder nimmt sie weg, wenn sie schon da ist, innen oder
 * außen. Ohne Auswahl gilt das Wort am Cursor; ohne Wort steht der Cursor danach zwischen den
 * leeren Zeichen.
 */
export function toggleFormatting(view: EditorView, type: MarkdownFormatting): void {
  const mark = (MARKS as Record<string, string | undefined>)[type];
  if (!mark) throw new Error(t('pluginErrors.unknownFormatting', { type: String(type) }));
  const char = mark[0]!;
  const { state } = view;
  const size = mark.length;
  view.dispatch(
    state.changeByRange((range) => {
      const target = range.empty ? (state.wordAt(range.head) ?? range) : range;
      const { from, to } = target;
      const line = state.doc.lineAt(from);
      const before = runLength(line.text, from - line.from - 1, -1, char);
      const endLine = state.doc.lineAt(to);
      const after = runLength(endLine.text, to - endLine.from, 1, char);
      if (carries(before, mark) && carries(after, mark)) {
        return {
          changes: [
            { from: from - size, to: from },
            { from: to, to: to + size },
          ],
          range: EditorSelection.range(range.anchor - size, range.head - size),
        };
      }
      const text = state.sliceDoc(from, to);
      const inner = text.length >= 2 * size;
      if (
        inner &&
        carries(runLength(text, 0, 1, char), mark) &&
        carries(runLength(text, text.length - 1, -1, char), mark)
      ) {
        return {
          changes: [
            { from, to: from + size },
            { from: to - size, to },
          ],
          range: EditorSelection.range(from, to - 2 * size),
        };
      }
      return {
        changes: [
          { from, insert: mark },
          { from: to, insert: mark },
        ],
        range: EditorSelection.range(range.anchor + size, range.head + size),
      };
    }),
    { userEvent: 'input', scrollIntoView: true },
  );
}

/** Einrückung, Listenzeichen, Aufgabenkästchen und Text einer Zeile. */
const LIST_LINE = /^(\s*(?:>\s?)*)(?:([-*+]|\d+[.)])(?:\s+|$)(?:\[(.)\](?:\s+|$))?)?(.*)$/su;

interface ListLine {
  readonly indent: string;
  readonly marker: string;
  readonly task: string | null;
  readonly text: string;
}

function parseListLine(text: string): ListLine {
  const match = LIST_LINE.exec(text);
  return {
    indent: match?.[1] ?? '',
    marker: match?.[2] ?? '',
    task: match?.[3] ?? null,
    text: match?.[4] ?? text,
  };
}

/** Die Zeilen aller Auswahlen; endet eine Auswahl am Zeilenanfang, zählt diese Zeile nicht mit. */
function selectedLines(state: EditorState): Line[] {
  const lines = new Map<number, Line>();
  for (const { from, to } of state.selection.ranges) {
    const last = state.doc.lineAt(to);
    const end = to > from && to === last.from ? last.number - 1 : last.number;
    for (let n = state.doc.lineAt(from).number; n <= end; n++) lines.set(n, state.doc.line(n));
  }
  const all = [...lines.values()].sort((a, b) => a.number - b.number);
  // Leere Zeilen zwischen Absätzen bekommen kein Zeichen, eine einzelne leere Zeile schon.
  const filled = all.filter((line) => line.text.trim() !== '');
  return filled.length > 0 ? filled : all;
}

function rewriteLines(view: EditorView, rewrite: (line: ListLine, index: number) => string): void {
  const { state } = view;
  const changes: ChangeSpec[] = selectedLines(state).flatMap((line, index) => {
    const parsed = parseListLine(line.text);
    // Nur den Anfang ersetzen, damit der Cursor im Text an seiner Stelle bleibt.
    const prefixEnd = line.text.length - parsed.text.length;
    const insert = parsed.indent + rewrite(parsed, index);
    return insert === line.text.slice(0, prefixEnd)
      ? []
      : [{ from: line.from, to: line.from + prefixEnd, insert }];
  });
  if (changes.length === 0) return;
  const set = state.changes(changes);
  view.dispatch({
    changes: set,
    selection: state.selection.map(set, 1),
    userEvent: 'input',
    scrollIntoView: true,
  });
}

function allLines(view: EditorView, test: (line: ListLine) => boolean): boolean {
  return selectedLines(view.state).every((line) => test(parseListLine(line.text)));
}

const isBullet = (line: ListLine) => /^[-*+]$/.test(line.marker) && line.task === null;
const isNumbered = (line: ListLine) => /^\d/.test(line.marker);

export function toggleBulletList(view: EditorView): void {
  const remove = allLines(view, isBullet);
  rewriteLines(view, () => (remove ? '' : '- '));
}

/** Nummeriert ab 1 durch, wie bei einer neuen Liste. */
export function toggleNumberedList(view: EditorView): void {
  const remove = allLines(view, isNumbered);
  rewriteLines(view, (_line, index) => (remove ? '' : `${index + 1}. `));
}

/**
 * Macht aus Zeilen Aufgaben. Sind es schon welche, hakt `cycle` sie ab und wieder auf; ohne `cycle`
 * bleibt nur das Listenzeichen, ein zweiter Aufruf macht wieder Aufgaben daraus.
 */
export function toggleCheckList(view: EditorView, cycle = false): void {
  const tasks = allLines(view, (line) => line.task !== null);
  const done = tasks && allLines(view, (line) => line.task !== ' ');
  rewriteLines(view, (line) => {
    const marker = line.marker || '-';
    if (!tasks) return `${marker} [${line.task ?? ' '}] `;
    if (cycle) return `${marker} [${done ? ' ' : 'x'}] `;
    return `${marker} `;
  });
}

export function toggleBlockquote(view: EditorView): void {
  const { state } = view;
  const lines = selectedLines(state);
  const remove = lines.every((line) => /^\s*>/.test(line.text));
  view.dispatch({
    changes: lines.map((line) => {
      const prefix = /^(\s*)> ?/.exec(line.text);
      return remove && prefix
        ? { from: line.from + prefix[1]!.length, to: line.from + prefix[0].length }
        : { from: line.from, insert: '> ' };
    }),
    userEvent: 'input',
  });
}

export function indentLines(view: EditorView, more: boolean): void {
  (more ? indentMore : indentLess)(view);
}
