import { syntaxTree } from '@codemirror/language';
import { EditorSelection, type ChangeSpec, type EditorState, type Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/** Auszeichnungen, die ein Kürzel setzt und wieder nimmt. */
export type InlineFormat = 'bold' | 'italic' | 'highlight';

interface Span {
  readonly from: number;
  readonly to: number;
}

/** Zeichen einer Auszeichnung: das erste setzt Mycel, die anderen erkennt es nur. */
const MARKS: Readonly<Record<InlineFormat, readonly string[]>> = {
  bold: ['**', '__'],
  italic: ['*', '_'],
  highlight: ['=='],
};

/** Knoten im Syntaxbaum, der die Auszeichnung samt Zeichen umfasst. */
const NODES: Readonly<Record<InlineFormat, string>> = {
  bold: 'StrongEmphasis',
  italic: 'Emphasis',
  highlight: 'Highlight',
};

interface Marked {
  /** Der Text zwischen den Zeichen. */
  readonly inner: Span;
  readonly mark: string;
}

/** Anfang einer Zeile, der Block-Auszeichnung ist: Zitat, Liste, Aufgabe, Überschrift. */
const LINE_PREFIX = /^\s*(?:>\s?)*(?:(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?|#{1,6}\s+)?/;

/** Wie viele gleiche Zeichen direkt vor (`-1`) oder hinter (`1`) einer Stelle stehen. */
function runLength(doc: Text, pos: number, char: string, direction: 1 | -1): number {
  const line = doc.lineAt(pos);
  let offset = pos - line.from + (direction === 1 ? 0 : -1);
  let count = 0;
  while (line.text[offset] === char) {
    count++;
    offset += direction;
  }
  return count;
}

/** Ob `count` Zeichen `*` die Auszeichnung enthalten: `***` ist fett und kursiv. */
function includesMark(count: number, mark: string): boolean {
  if (mark.length === 1) return count === 1 || count === 3;
  return mark === '==' ? count === 2 : count === 2 || count === 3;
}

/** Zieht Auszeichnung am Rand der Auswahl aus ihr heraus: `[**fett**]` wird `**[fett]**`. */
function withoutOuterMarks(doc: Text, span: Span, mark: string): Span {
  const char = mark[0]!;
  const length = span.to - span.from;
  const start = Math.min(runLength(doc, span.from, char, 1), length);
  const end = Math.min(runLength(doc, span.to, char, -1), length);
  const count = Math.min(start, end);
  if (count === 0 || length <= 2 * count || !includesMark(count, mark)) return span;
  return { from: span.from + count, to: span.to - count };
}

/** Der ausgezeichnete Text samt Zeichen; `null`, wenn die Auszeichnung hier nicht gilt. */
function markAround(state: EditorState, span: Span, format: InlineFormat): Marked | null {
  const { doc } = state;
  for (const mark of MARKS[format]) {
    const inner = withoutOuterMarks(doc, span, mark);
    const before = runLength(doc, inner.from, mark[0]!, -1);
    const after = runLength(doc, inner.to, mark[0]!, 1);
    if (includesMark(before, mark) && includesMark(after, mark)) return { inner, mark };
  }
  // Mitten in einer längeren Stelle: „zwei“ in `**zwei Wörter**`.
  const innermost = syntaxTree(state).resolveInner(span.from, 1);
  for (let node: typeof innermost | null = innermost; node; node = node.parent) {
    if (node.name !== NODES[format] || node.to < span.to) continue;
    const length = format === 'italic' ? 1 : 2;
    return {
      inner: { from: node.from + length, to: node.to - length },
      mark: state.sliceDoc(node.from, node.from + length),
    };
  }
  return null;
}

/** Die Zeichen um einen ausgezeichneten Text löschen. */
function unmark({ inner, mark }: Marked): ChangeSpec[] {
  return [
    { from: inner.from - mark.length, to: inner.from },
    { from: inner.to, to: inner.to + mark.length },
  ];
}

/** Eine Auswahl über mehrere Zeilen, je Zeile der Text ohne Listenzeichen und Leerraum am Rand. */
function textSpans(doc: Text, from: number, to: number): Span[] {
  const spans: Span[] = [];
  for (let line = doc.lineAt(from); ; line = doc.line(line.number + 1)) {
    const prefix = LINE_PREFIX.exec(line.text)?.[0].length ?? 0;
    const start = Math.max(from, line.from + prefix);
    const text = doc.sliceString(start, Math.max(start, Math.min(to, line.to)));
    const lead = text.length - text.trimStart().length;
    const trimmed = text.trim();
    if (trimmed !== '') {
      spans.push({ from: start + lead, to: start + lead + trimmed.length });
    }
    if (line.to >= to) return spans;
  }
}

function toggleAtCursor(state: EditorState, pos: number, format: InlineFormat) {
  const { doc } = state;
  const [mark = ''] = MARKS[format];
  const word = state.wordAt(pos);
  const around = markAround(state, word ?? { from: pos, to: pos }, format);
  // Am Ende des ausgezeichneten Texts beendet das Kürzel ihn: tippen, Strg+B, weiterschreiben.
  const closing = MARKS[format].find((each) => {
    const line = doc.lineAt(pos);
    const before = line.text.slice(0, pos - line.from);
    return (
      includesMark(runLength(doc, pos, each[0]!, 1), each) &&
      /\S$/.test(before) &&
      !before.endsWith(each[0]!) &&
      before.includes(each)
    );
  });
  if (closing) return { range: EditorSelection.cursor(pos + closing.length) };
  if (around) {
    // Auch ein eben gesetztes, noch leeres Paar.
    return { changes: unmark(around), range: EditorSelection.cursor(pos - around.mark.length) };
  }
  if (!word) {
    return {
      changes: { from: pos, insert: mark + mark },
      range: EditorSelection.cursor(pos + mark.length),
    };
  }
  return {
    changes: [
      { from: word.from, insert: mark },
      { from: word.to, insert: mark },
    ],
    range: EditorSelection.cursor(pos + mark.length),
  };
}

/**
 * Setzt eine Auszeichnung um die Auswahl oder das Wort am Cursor und nimmt sie wieder weg, wenn sie
 * schon da ist. Über mehrere Zeilen bekommt jede ihre eigene, denn Markdown setzt sie nicht über
 * Absätze und Listenpunkte fort.
 */
export function toggleFormat(view: EditorView, format: InlineFormat): void {
  const { state } = view;
  const { doc } = state;
  const [mark = ''] = MARKS[format];
  view.dispatch(
    state.changeByRange((range) => {
      if (range.empty) return toggleAtCursor(state, range.head, format);
      const spans = textSpans(doc, range.from, range.to).map((span) => ({
        span,
        around: markAround(state, span, format),
      }));
      const isSet = spans.every(({ around }) => around !== null);
      const removed = new Set<number>();
      const changes: ChangeSpec[] = spans.flatMap(({ span, around }) => {
        if (around) {
          // Zwei Zeilen können in derselben Auszeichnung stehen.
          if (!isSet || removed.has(around.inner.from)) return [];
          removed.add(around.inner.from);
          return unmark(around);
        }
        return [
          { from: span.from, insert: mark },
          { from: span.to, insert: mark },
        ];
      });
      const set = state.changes(changes);
      // Ausgewählt bleibt der Text ohne seine Zeichen, dann nimmt derselbe Druck sie zurück.
      const from = set.mapPos(range.from, 1);
      const to = Math.max(from, set.mapPos(range.to, -1));
      return { changes, range: EditorSelection.range(from, to) };
    }),
    { userEvent: 'input.format', scrollIntoView: true },
  );
  view.focus();
}

const ADDRESS = /^(?:https?:\/\/|mailto:)\S+$/i;

/** Macht aus der Auswahl einen Link `[Text](Adresse)`; der Cursor steht, wo noch etwas fehlt. */
export function insertLink(view: EditorView): void {
  const { state } = view;
  view.dispatch(
    state.changeByRange(({ from, to }) => {
      const text = state.sliceDoc(from, to);
      const isAddress = ADDRESS.test(text);
      return {
        changes: { from, to, insert: isAddress ? `[](${text})` : `[${text}]()` },
        range: EditorSelection.cursor(from + (isAddress || text === '' ? 1 : text.length + 3)),
      };
    }),
    { userEvent: 'input.format', scrollIntoView: true },
  );
  view.focus();
}

/** Setzt `[[…]]` um die Auswahl; der Cursor steht darin, und die Vorschläge erscheinen. */
export function insertWikiLink(view: EditorView): void {
  const { state } = view;
  view.dispatch(
    state.changeByRange(({ from, to }) => ({
      changes: [
        { from, insert: '[[' },
        { from: to, insert: ']]' },
      ],
      range: EditorSelection.cursor(to + 2),
    })),
    // Wie getippt, damit die Vorschlagsliste aufgeht.
    { userEvent: 'input.type', scrollIntoView: true },
  );
  view.focus();
}
