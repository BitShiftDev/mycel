import { syntaxTree } from '@codemirror/language';
import type { ChangeSpec, EditorState, Line, TransactionSpec } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

/** Arten von Listen; eine Aufgabe ist ein Listenpunkt mit Kästchen, gleich mit welchem Zeichen. */
export type ListFormat = 'bullet' | 'ordered' | 'task';

/** Was vor dem Text einer Zeile steht, in seine Teile zerlegt. */
interface LineParts {
  readonly line: Line;
  /** Zitatzeichen samt Abstand, etwa `> `. */
  readonly quote: string;
  readonly indent: string;
  /** Listenzeichen, etwa `-` oder `3.`. */
  readonly marker: string;
  readonly gap: string;
  /** Kästchen samt Abstand, etwa `[x] `. */
  readonly task: string;
  /** Rauten samt Abstand, etwa `## `. */
  readonly heading: string;
  /** Länge aller Teile zusammen. */
  readonly length: number;
  readonly isBlank: boolean;
}

const QUOTE_MARK = /^[ \t]{0,3}>[ \t]?/;
const PARTS =
  /^((?:[ \t]{0,3}>[ \t]?)*)([ \t]*)(?:([-*+]|\d{1,9}[.)])(?:([ \t]+)(\[[^\]]\](?:[ \t]+|$))?|$))?(#{1,6}(?:[ \t]+|$))?/;

/** Blöcke, deren Zeilen kein Fließtext sind; Listen- und Rautenzeichen zerstörten sie. */
const LITERAL = new Set([
  'FencedCode',
  'CodeBlock',
  'BlockMath',
  'HTMLBlock',
  'CommentBlock',
  'Frontmatter',
]);
const SETEXT = /^SetextHeading([12])$/;
/** Blöcke, die ein Zitat nur als Ganzes aufnimmt. */
const WHOLE = new Set([...LITERAL, 'Table', 'Paragraph', 'SetextHeading1', 'SetextHeading2']);

/** So viele Zeilen sieht sich die Anzeige an; bei „Alles markieren“ zählte sie sonst jede. */
const MAX_INSPECTED = 200;

function partsOf(line: Line): LineParts {
  const match = PARTS.exec(line.text);
  const [all = '', quote = '', indent = '', marker = '', gap = '', task = '', heading = ''] =
    match ?? [];
  const isBlank = line.text.slice(quote.length).trim() === '';
  return { line, quote, indent, marker, gap, task, heading, length: all.length, isBlank };
}

function ancestor(
  state: EditorState,
  pos: number,
  side: 1 | -1,
  matches: (name: string) => boolean,
): SyntaxNode | null {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, side);
  while (node && !matches(node.name)) node = node.parent;
  return node;
}

/** Der Block um den ersten Buchstaben einer Zeile, sonst `null`. */
function blockAt(
  state: EditorState,
  { line, quote, indent, marker, gap }: LineParts,
  matches: (name: string) => boolean,
): SyntaxNode | null {
  const before = quote.length + indent.length;
  return (
    ancestor(state, line.from + before, 1, matches) ??
    ancestor(state, line.from + before + marker.length + gap.length, 1, matches)
  );
}

/** Ob die Stelle in Code, einer abgesetzten Formel oder den Eigenschaften liegt. */
export function isLiteralAt(state: EditorState, pos: number): boolean {
  return isInside(state, pos, (name) => LITERAL.has(name));
}

/** Ob die Stelle in den Eigenschaften am Anfang der Notiz liegt. */
export function isPropertiesAt(state: EditorState, pos: number): boolean {
  return isInside(state, pos, (name) => name === 'Frontmatter');
}

/** Auch direkt davor und dahinter: Der Cursor steht dann in der ersten oder letzten Zeile. */
function isInside(state: EditorState, pos: number, matches: (name: string) => boolean): boolean {
  return ([-1, 1] as const).some((side) => ancestor(state, pos, side, matches));
}

/** Zeilen der Auswahl; endet sie am Anfang einer Zeile, gehört diese nicht mehr dazu. */
function touchedLines(state: EditorState, max = Infinity): Line[] {
  const { doc, selection } = state;
  const lines = new Map<number, Line>();
  for (const { from, to } of selection.ranges) {
    let line = doc.lineAt(from);
    while (lines.size < max) {
      lines.set(line.number, line);
      if (line.to >= to || line.number === doc.lines) break;
      line = doc.line(line.number + 1);
      if (line.from === to) break;
    }
  }
  return [...lines.values()].sort((a, b) => a.number - b.number);
}

/** Unterstreichung einer Überschrift (`===`): gehört zur Zeile darüber und bekommt nie Zeichen. */
function isUnderline(state: EditorState, parts: LineParts): boolean {
  const node = blockAt(state, parts, (name) => SETEXT.test(name));
  return node !== null && state.doc.lineAt(node.to).number === parts.line.number;
}

/** Die Zeilen, die Listen und Überschriften annehmen; Leerzeilen nur, wenn es sonst nichts gibt. */
function proseLines(state: EditorState, max?: number): LineParts[] {
  const parts = touchedLines(state, max)
    .map(partsOf)
    .filter(
      (each) =>
        !blockAt(state, each, (name) => LITERAL.has(name) || name === 'Table') &&
        !isUnderline(state, each),
    );
  const written = parts.filter(({ isBlank }) => !isBlank);
  return written.length > 0 ? written : parts.slice(0, 1);
}

function listFormatOf({ marker, task }: LineParts): ListFormat | null {
  if (marker === '') return null;
  if (task !== '') return 'task';
  return /\d/.test(marker) ? 'ordered' : 'bullet';
}

function setextOf(state: EditorState, parts: LineParts): SyntaxNode | null {
  return parts.heading === '' ? blockAt(state, parts, (name) => SETEXT.test(name)) : null;
}

function headingLevelOf(state: EditorState, parts: LineParts): number {
  if (parts.heading !== '') return parts.heading.trim().length;
  return Number(SETEXT.exec(setextOf(state, parts)?.name ?? '')?.[1] ?? 0);
}

/** Was für alle Zeilen der Auswahl gilt. */
export interface LineFormats {
  readonly list: ListFormat | null;
  /** Ebene der Überschrift, 0 ohne. */
  readonly heading: number;
  readonly quote: boolean;
}

export function lineFormats(state: EditorState): LineFormats {
  const lines = proseLines(state, MAX_INSPECTED);
  const [first] = lines;
  const quoted = touchedLines(state, MAX_INSPECTED).map(partsOf);
  const list = first ? listFormatOf(first) : null;
  const heading = first ? headingLevelOf(state, first) : 0;
  return {
    list: lines.every((each) => listFormatOf(each) === list) ? list : null,
    heading: lines.every((each) => headingLevelOf(state, each) === heading) ? heading : 0,
    quote: isQuoted(quoted),
  };
}

function isQuoted(lines: readonly LineParts[]): boolean {
  const written = lines.filter(({ isBlank }) => !isBlank);
  const counted = written.length > 0 ? written : lines;
  return counted.length > 0 && counted.every(({ quote }) => quote !== '');
}

/** Eine Änderung mit der Auswahl dahinter: An einer leeren Zeile steht der Cursor nach dem Zeichen. */
function withSelection(state: EditorState, specs: readonly ChangeSpec[]): TransactionSpec {
  const changes = state.changes(specs);
  return {
    changes,
    selection: state.selection.map(changes, 1),
    userEvent: 'input.format',
    scrollIntoView: true,
  };
}

/** Breite von Leerraum in Spalten; ein Tab reicht bis zur nächsten durch vier teilbaren. */
function columnsOf(indent: string): number {
  let column = 0;
  for (const char of indent) column += char === '\t' ? 4 - (column % 4) : 1;
  return column;
}

const depthOf = (quote: string): number => quote.split('>').length;

/** Ein Listenpunkt, dessen Unterpunkte noch folgen können. */
interface OpenItem {
  /** Spalte, ab der eine Zeile zu ihm gehört, vor der Änderung. */
  readonly content: number;
  /** Um so viel ist sein Zeichen breiter geworden. */
  readonly grown: number;
  /** Um so viel rücken seine Unterpunkte ein; steht mit dem ersten fest. */
  shift: number | null;
}

/** Zählt nummerierte Zeilen je Einzug und macht dort weiter, wo die Liste darüber aufhört. */
class Numbering {
  private readonly next = new Map<number, number>();

  constructor(private readonly state: EditorState) {}

  take({ line, quote, indent, marker }: LineParts): number {
    const column = columnsOf(indent);
    for (const deeper of this.next.keys()) if (deeper > column) this.next.delete(deeper);
    const number = this.next.get(column) ?? this.start(line, quote, column, marker);
    this.next.set(column, number + 1);
    return number;
  }

  private start(line: Line, quote: string, column: number, marker: string): number {
    if (/\d/.test(marker)) return Number.parseInt(marker, 10);
    if (line.number === 1) return 1;
    const above = partsOf(this.state.doc.line(line.number - 1));
    const continues =
      listFormatOf(above) !== null &&
      /\d/.test(above.marker) &&
      depthOf(above.quote) === depthOf(quote) &&
      columnsOf(above.indent) === column;
    return continues ? Number.parseInt(above.marker, 10) + 1 : 1;
  }
}

function removeLists(lines: readonly LineParts[]): ChangeSpec[] {
  const base = lines[0]?.indent ?? '';
  return lines.map(({ line, quote, indent, marker, gap, task }) => {
    const from = line.from + quote.length;
    const to = from + indent.length + marker.length + gap.length + task.length;
    // Der Einzug der Unterpunkte machte aus Text sonst Code.
    return { from, to, insert: indent.startsWith(base) ? base : indent };
  });
}

function setLists(state: EditorState, lines: readonly LineParts[], format: ListFormat) {
  const { doc } = state;
  const targets = new Map(lines.map((parts) => [parts.line.number, parts]));
  const last = lines.at(-1)?.line.number ?? 0;
  const numbering = new Numbering(state);
  const changes: ChangeSpec[] = [];
  const open: OpenItem[] = [];
  let depth = 0;
  for (let number = lines[0]?.line.number ?? 1; number <= doc.lines; number++) {
    const target = targets.get(number);
    const parts = target ?? partsOf(doc.line(number));
    const { line, quote, indent, marker, gap, task, heading, isBlank } = parts;
    if (isBlank && !target) continue;
    const column = columnsOf(indent);
    if (depthOf(quote) !== depth) open.length = 0;
    depth = depthOf(quote);
    while (open.length > 0 && column < open.at(-1)!.content) open.pop();
    if (number > last && open.length === 0) break;
    // `10. ` ist breiter als `- `: Unterpunkte mit zwei Leerzeichen gehörten sonst nicht mehr dazu.
    let shift = 0;
    for (const item of open) {
      item.shift ??= Math.max(0, item.content + item.grown - column);
      shift += item.shift;
    }
    const start = line.from + quote.length + indent.length;
    if (shift > 0) changes.push({ from: start, insert: ' '.repeat(shift) });
    if (!target) continue;

    const isNumbered = /\d/.test(marker);
    const mark =
      format === 'ordered'
        ? `${numbering.take(parts)}${marker.endsWith(')') ? ')' : '.'}`
        : marker !== '' && (format === 'task' || !isNumbered)
          ? marker
          : '-';
    const space = gap || ' ';
    const box = format === 'task' ? task || '[ ] ' : '';
    changes.push({
      from: start,
      to: start + marker.length + gap.length + task.length + (marker === '' ? heading.length : 0),
      insert: mark + space + box,
    });
    if (marker !== '') {
      const content = column + marker.length + gap.length;
      open.push({
        content,
        grown: mark.length + space.length - marker.length - gap.length,
        shift: null,
      });
    }
  }
  return changes;
}

/**
 * Macht aus den Zeilen der Auswahl eine Liste oder wieder Text, wenn sie schon eine dieser Art
 * sind. Eine andere Liste wird umgewandelt, Unterpunkte bleiben Unterpunkte.
 */
export function listChange(state: EditorState, format: ListFormat): TransactionSpec {
  const lines = proseLines(state);
  const isSet = lines.length > 0 && lines.every((each) => listFormatOf(each) === format);
  return withSelection(state, isSet ? removeLists(lines) : setLists(state, lines, format));
}

/**
 * Setzt die Zeilen der Auswahl auf eine Überschrift der Ebene 1 bis 6. Haben sie die schon oder ist
 * `level` 0, werden sie wieder Text. Listenzeichen weichen der Überschrift.
 */
export function headingChange(state: EditorState, level: number): TransactionSpec {
  const lines = proseLines(state);
  const isSet = lines.every((each) => headingLevelOf(state, each) === level);
  const changes = lines.flatMap((parts): ChangeSpec[] => {
    const { line, quote, indent, marker, gap, task, heading, length } = parts;
    const start = line.from + quote.length;
    const end = line.from + length;
    const specs: ChangeSpec[] = [];
    if (level === 0 || isSet) {
      if (heading !== '') specs.push({ from: end - heading.length, to: end });
    } else {
      const to = heading === '' ? start + (indent + marker + gap + task).length : end;
      specs.push({ from: start, to, insert: `${'#'.repeat(level)} ` });
    }
    const setext = setextOf(state, parts);
    if (setext) {
      const underline = state.doc.lineAt(setext.to);
      specs.push({ from: underline.from - 1, to: underline.to });
    }
    return specs;
  });
  return withSelection(state, changes);
}

/**
 * Setzt `>` vor die Zeilen der Auswahl oder nimmt es weg. Absätze, Tabellen und Codeblöcke gelten
 * ganz: Eine Zeile mitten in einem Absatz ohne `>` gehörte weiter zum Zitat.
 */
export function quoteChange(state: EditorState): TransactionSpec {
  const { doc } = state;
  const lines = new Map<number, LineParts>();
  for (const line of touchedLines(state)) {
    if (lines.has(line.number)) continue;
    const parts = partsOf(line);
    const block = blockAt(state, parts, (name) => WHOLE.has(name));
    if (block?.name === 'Frontmatter') continue;
    lines.set(line.number, parts);
    if (!block) continue;
    const end = doc.lineAt(block.to).number;
    for (let number = doc.lineAt(block.from).number; number <= end; number++) {
      lines.set(number, partsOf(doc.line(number)));
    }
  }
  const all = [...lines.values()].sort((a, b) => a.line.number - b.line.number);
  const isSet = isQuoted(all);
  const changes = all.flatMap(({ line, quote }): ChangeSpec[] => {
    if (isSet) {
      const mark = QUOTE_MARK.exec(line.text)?.[0] ?? '';
      return [{ from: line.from, to: line.from + mark.length }];
    }
    if (quote !== '') return [];
    return [{ from: line.from, insert: line.text === '' && all.length > 1 ? '>' : '> ' }];
  });
  return withSelection(state, changes);
}
