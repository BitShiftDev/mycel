import {
  EditorSelection,
  type ChangeSpec,
  type EditorState,
  type Text,
  type TransactionSpec,
} from '@codemirror/state';
import { ownBlock } from '../editor/own-block';
import { isLiteralAt } from './line-format';

/** Ein eigener Baustein: Text, der vor und hinter das Markierte kommt. */
export interface SnippetText {
  readonly before: string;
  readonly after: string;
}

interface Span {
  readonly from: number;
  readonly to: number;
}

/** Zitatzeichen, mit denen der Text davor endet, etwa bei einem Callout. */
const QUOTE_END = /(?:^|\n)((?:[ \t]*>)+[ \t]*)$/;

/** Ob der Baustein eigene Zeilen braucht; in einer Tabellenzelle hat er dann keinen Platz. */
export function isBlockSnippet({ before, after }: SnippetText): boolean {
  return `${before}${after}`.includes('\n') || /^\s*>/.test(before);
}

/** Endet der Text davor in einem Zitat, bekommt jede weitere Zeile des Markierten das Zeichen. */
function linePrefix({ before }: SnippetText): string {
  return QUOTE_END.exec(before)?.[1] ?? '';
}

/** Ohne Leerraum und Umbrüche am Rand; ein Doppelklick markiert sie je nach System mit. */
function trimmed(doc: Text, { from, to }: Span): Span {
  const text = doc.sliceString(from, to);
  if (text.trim() === '') return { from, to };
  return {
    from: from + text.length - text.trimStart().length,
    to: to - (text.length - text.trimEnd().length),
  };
}

/**
 * Der Text im Baustein, wenn die Auswahl genau darin steht oder ihn ganz umfasst. Ein Baustein mit
 * nur einer Seite fügt bei jedem Klick ein und lässt sich deshalb nicht zurücknehmen.
 */
function innerOf({ doc }: EditorState, range: Span, { before, after }: SnippetText): Span | null {
  if (before === '' || after === '') return null;
  for (const { from, to } of [range, trimmed(doc, range)]) {
    if (
      from >= before.length &&
      doc.sliceString(from - before.length, from) === before &&
      doc.sliceString(to, to + after.length) === after
    ) {
      return { from, to };
    }
    const inner = { from: from + before.length, to: to - after.length };
    if (
      inner.from <= inner.to &&
      doc.sliceString(from, inner.from) === before &&
      doc.sliceString(inner.to, to) === after
    ) {
      return inner;
    }
  }
  return null;
}

/** Ob der Baustein um die Auswahl steht; derselbe Knopf nimmt ihn dann zurück. */
export function isSnippetSet(state: EditorState, snippet: SnippetText): boolean {
  return innerOf(state, state.selection.main, snippet) !== null;
}

/** Die Anfänge aller Zeilen der Auswahl außer der ersten. */
function nextLineStarts(doc: Text, { from, to }: Span): number[] {
  const starts: number[] = [];
  for (let line = doc.lineAt(from); line.to < to;) {
    line = doc.line(line.number + 1);
    starts.push(line.from);
  }
  return starts;
}

function removal(doc: Text, inner: Span, snippet: SnippetText): ChangeSpec[] {
  const prefix = linePrefix(snippet);
  return [
    { from: inner.from - snippet.before.length, to: inner.from },
    ...nextLineStarts(doc, inner)
      .filter((start) => prefix !== '' && doc.sliceString(start, start + prefix.length) === prefix)
      .map((start) => ({ from: start, to: start + prefix.length })),
    { from: inner.to, to: inner.to + snippet.after.length },
  ];
}

/** Ganz am Anfang der Notiz begänne `---` die Eigenschaften. */
function withoutProperties(from: number, insert: string): string {
  return from === 0 && insert.startsWith('---') ? `\n${insert}` : insert;
}

/** Setzt den Baustein auf eigene Zeilen, mit Leerzeilen zum Text ringsum. */
function blockChange(state: EditorState, snippet: SnippetText): TransactionSpec {
  const { doc } = state;
  const { main } = state.selection;
  const { before, after } = snippet;
  if (main.empty) {
    const text = before + after;
    const block = ownBlock(doc, main.head, text);
    const insert = withoutProperties(block.from, block.insert);
    return {
      changes: { from: block.from, insert },
      selection: { anchor: block.from + insert.indexOf(text) + before.length },
    };
  }
  const { from, to } = trimmed(doc, main);
  const [first, last] = [doc.lineAt(from), doc.lineAt(to)];
  const isWritten = (number: number) =>
    number >= 1 && number <= doc.lines && doc.line(number).text.trim() !== '';
  const isLineStart = doc.sliceString(first.from, from).trim() === '';
  const isLineEnd = doc.sliceString(to, last.to).trim() === '';
  const start = isLineStart ? first.from : from;
  const lead = isLineStart ? (isWritten(first.number - 1) ? '\n' : '') : '\n\n';
  const trail = isLineEnd ? (isWritten(last.number + 1) ? '\n' : '') : '\n\n';
  const opening = withoutProperties(start, lead + before);
  const prefix = linePrefix(snippet);
  const changes = state.changes([
    { from: start, insert: opening },
    ...(prefix === ''
      ? []
      : nextLineStarts(doc, { from, to }).map((line) => ({ from: line, insert: prefix }))),
    { from: to, insert: after + trail },
  ]);
  return {
    changes,
    selection: { anchor: start + opening.length, head: changes.mapPos(to, -1) },
  };
}

/**
 * Setzt einen Baustein um die Auswahl oder an den Cursor, der dann zwischen beiden Teilen steht, und
 * nimmt ihn wieder weg, wenn er schon da ist. Was mehrere Zeilen hat, bekommt eigene; in Code und
 * Formeln steht es dagegen genau dort, wo der Cursor ist.
 */
export function snippetChange(state: EditorState, snippet: SnippetText): TransactionSpec {
  const { doc, selection } = state;
  const { before, after } = snippet;
  const isSet = isSnippetSet(state, snippet);
  const options = { userEvent: 'input.format', scrollIntoView: true };
  if (!isSet && isBlockSnippet(snippet) && !isLiteralAt(state, selection.main.from)) {
    return { ...blockChange(state, snippet), ...options };
  }
  return {
    ...state.changeByRange((range) => {
      const inner = innerOf(state, range, snippet);
      // Bei mehreren Cursorn entscheidet der erste, sonst wechselten sie sich ab.
      if (isSet && !inner) return { range };
      // Ausgewählt bleibt der Text ohne den Baustein, dann nimmt derselbe Klick ihn zurück.
      if (inner) {
        const changes = state.changes(removal(doc, inner, snippet));
        const [from, to] = [changes.mapPos(inner.from), changes.mapPos(inner.to)];
        return { changes, range: EditorSelection.range(from, to) };
      }
      const { from, to } = trimmed(doc, range);
      return {
        changes: [
          { from, insert: before },
          { from: to, insert: after },
        ],
        range: EditorSelection.range(from + before.length, to + before.length),
      };
    }),
    ...options,
  };
}
