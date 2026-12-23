/**
 * Tabellenmodell für den Tabellen-Editor der Live Preview (Bauplan 5, P4): GFM-Tabellen als
 * Zellen und Ausrichtungen, dazu die Änderungen als reine Funktionen. Das Modell hält den rohen
 * Markdown-Text jeder Zelle (`\|` bleibt stehen), so geht beim Hin und Zurück nichts verloren.
 */

/** Ausrichtung einer Spalte; `null` ist die Voreinstellung. */
export type TableAlign = 'left' | 'center' | 'right' | null;

export interface TableModel {
  /** Zeilen mit Zellen; `cells[0]` ist die Kopfzeile, jede Zeile hat gleich viele Zellen. */
  readonly cells: readonly (readonly string[])[];
  /** Ausrichtung je Spalte. */
  readonly align: readonly TableAlign[];
}

const DELIMITER_CELL = /^:?-+:?$/;
const MIN_COLUMN_WIDTH = 3;

/** Teilt eine Zeile an unmaskierten `|`; führendes und schließendes `|` sind optional. */
export function splitTableRow(line: string): string[] {
  const text = line.trim();
  const cells: string[] = [];
  let current = '';
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (char === '\\' && index + 1 < text.length) {
      current += char + text[index + 1];
      index++;
    } else if (char === '|') {
      cells.push(current);
      current = '';
    } else current += char;
  }
  cells.push(current);
  if (text.startsWith('|')) cells.shift();
  if (text.endsWith('|') && !text.endsWith('\\|') && cells.length > 0) cells.pop();
  return cells.map((cell) => cell.trim());
}

/**
 * Wo der Inhalt einer Zelle in ihrer Zeile steht, ohne den Leerraum darum; `null`, wenn die Zeile
 * nicht so viele Zellen hat. Eine leere Zelle beginnt hinter dem Leerzeichen nach dem Strich.
 */
export function cellSpan(line: string, column: number): { from: number; to: number } | null {
  let from = line.length - line.trimStart().length;
  if (line[from] === '|') from++;
  let rest = column;
  let at = from;
  for (; at < line.length; at++) {
    if (line[at] === '\\') at++;
    else if (line[at] === '|') {
      if (rest-- === 0) break;
      from = at + 1;
    }
  }
  if (rest > 0) return null;
  const text = line.slice(from, at);
  if (text.trim() === '')
    return { from: from + Math.min(text.length, 1), to: from + Math.min(text.length, 1) };
  const start = from + text.length - text.trimStart().length;
  return { from: start, to: start + text.trim().length };
}

function alignOf(cell: string): TableAlign {
  const left = cell.startsWith(':');
  const right = cell.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  return left ? 'left' : null;
}

/**
 * Liest eine Tabelle aus ihrem Quelltext; `null`, wenn die Trennzeile fehlt oder nicht passt.
 *
 * Text rechts von der letzten Spalte bekommt eigene Spalten ohne Überschrift: Die Leseansicht lässt
 * ihn weg, der Editor schriebe die Tabelle beim nächsten Tippen aber ohne ihn zurück. Typisch ist
 * `[[Ziel|Alias]]` ohne `\`, das zu zwei Zellen wird.
 */
export function parseTable(source: string): TableModel | null {
  const lines = source.split('\n').filter((line) => line.trim() !== '');
  if (lines.length < 2) return null;
  const header = splitTableRow(lines[0]!);
  const delimiter = splitTableRow(lines[1]!);
  if (header.length === 0 || !delimiter.every((cell) => DELIMITER_CELL.test(cell))) return null;
  const rows = [header, ...lines.slice(2).map(splitTableRow)];
  const columns = rows.reduce((most, row) => {
    let used = row.length;
    while (used > most && row[used - 1] === '') used--;
    return Math.max(most, used);
  }, header.length);
  return {
    cells: rows.map((row) => Array.from({ length: columns }, (_, index) => row[index] ?? '')),
    align: Array.from({ length: columns }, (_, index) => alignOf(delimiter[index] ?? '')),
  };
}

function textWidth(text: string): number {
  return [...text].length;
}

function delimiterCell(align: TableAlign, width: number): string {
  const left = align === 'left' || align === 'center' ? ':' : '';
  const right = align === 'right' || align === 'center' ? ':' : '';
  return left + '-'.repeat(Math.max(1, width - left.length - right.length)) + right;
}

/** Schreibt das Modell als Tabelle mit gleich breiten Spalten, wie man sie von Hand setzt. */
export function serializeTable(model: TableModel): string {
  const columns = model.align.length;
  const widths = Array.from({ length: columns }, (_, column) =>
    Math.max(MIN_COLUMN_WIDTH, ...model.cells.map((row) => textWidth(row[column] ?? ''))),
  );
  const line = (cells: readonly string[]): string =>
    `| ${cells.map((cell, column) => cell + ' '.repeat(widths[column]! - textWidth(cell))).join(' | ')} |`;
  const delimiter = `| ${model.align.map((align, column) => delimiterCell(align, widths[column]!)).join(' | ')} |`;
  const [header, ...rows] = model.cells;
  return [line(header ?? []), delimiter, ...rows.map(line)].join('\n');
}

/** Zellentext für das Modell: Zeilenumbrüche werden `<br>`, `|` wird maskiert. */
export function toCellText(text: string): string {
  return escapeCellText(text).trim();
}

/** Wie {@link toCellText}, behält aber Leerraum am Rand, etwa für ein Stück mitten in der Zelle. */
export function escapeCellText(text: string): string {
  return text
    .replace(/[^\S\n]*\n[^\S\n]*/g, '<br>')
    .replace(/(\\*)\|/g, (match, slashes: string) =>
      slashes.length % 2 === 0 ? `${slashes}\\|` : match,
    );
}

/** Gegenstück zu `toCellText` fürs Eingabefeld: `<br>` steht dort als Umbruch. */
export function toInputText(cell: string): string {
  return cell.replace(/<br\s*\/?>/gi, '\n');
}

function emptyRow(columns: number): string[] {
  return Array.from({ length: columns }, () => '');
}

/** Neue leere Tabelle; die Kopfzeile bleibt leer, damit man sie gleich ausfüllen kann. */
export function emptyTable(columns: number, rows: number): TableModel {
  return {
    cells: Array.from({ length: rows + 1 }, () => emptyRow(columns)),
    align: Array.from({ length: columns }, () => null),
  };
}

export function columnCount(model: TableModel): number {
  return model.align.length;
}

/** Zeilen einschließlich Kopfzeile. */
export function rowCount(model: TableModel): number {
  return model.cells.length;
}

/** Fügt eine leere Zeile ein; `at` zählt ab 1 (die Kopfzeile bleibt oben), `rowCount` hängt an. */
export function insertRow(model: TableModel, at: number): TableModel {
  const index = Math.min(Math.max(at, 1), model.cells.length);
  const cells = [...model.cells];
  cells.splice(index, 0, emptyRow(columnCount(model)));
  return { ...model, cells };
}

/** Fügt eine leere Spalte vor `at` ein; `columnCount` hängt an. */
export function insertColumn(model: TableModel, at: number): TableModel {
  const index = Math.min(Math.max(at, 0), columnCount(model));
  const insert = <T>(row: readonly T[], value: T): T[] => {
    const next = [...row];
    next.splice(index, 0, value);
    return next;
  };
  return {
    cells: model.cells.map((row) => insert(row, '')),
    align: insert(model.align, null),
  };
}

/** Entfernt Zeilen (ab 1); die Kopfzeile bleibt immer. */
export function deleteRows(model: TableModel, rows: Iterable<number>): TableModel {
  const drop = new Set(rows);
  return { ...model, cells: model.cells.filter((_, index) => index === 0 || !drop.has(index)) };
}

/** Entfernt Spalten; `null`, wenn keine übrig bliebe. */
export function deleteColumns(model: TableModel, columns: Iterable<number>): TableModel | null {
  const drop = new Set(columns);
  const keep = model.align.map((_, index) => index).filter((index) => !drop.has(index));
  if (keep.length === 0) return null;
  return {
    cells: model.cells.map((row) => keep.map((index) => row[index] ?? '')),
    align: keep.map((index) => model.align[index] ?? null),
  };
}

function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** Verschiebt eine Zeile (ab 1) an eine andere Stelle (ab 1). */
export function moveRow(model: TableModel, from: number, to: number): TableModel {
  if (from < 1 || to < 1 || from >= model.cells.length || to >= model.cells.length) return model;
  return { ...model, cells: move(model.cells, from, to) };
}

/** Verschiebt eine Spalte samt Ausrichtung. */
export function moveColumn(model: TableModel, from: number, to: number): TableModel {
  const last = columnCount(model) - 1;
  if (from < 0 || to < 0 || from > last || to > last) return model;
  return {
    cells: model.cells.map((row) => move(row, from, to)),
    align: move(model.align, from, to),
  };
}

/**
 * Reihenfolge, wenn die Stellen in `items` (aufsteigend) zusammen in die Lücke vor `gap` ziehen;
 * `gap` zählt am bisherigen Stand, `count` ist die Lücke am Ende.
 */
function orderWithBlockAt(count: number, items: readonly number[], gap: number): number[] {
  const block = new Set(items);
  const others = Array.from({ length: count }, (_, index) => index).filter((i) => !block.has(i));
  return [...others.filter((i) => i < gap), ...items, ...others.filter((i) => i >= gap)];
}

/** Zieht Zeilen (ab 1) als Block vor die Zeile `gap`; die Kopfzeile bleibt oben. */
export function moveRowsTo(model: TableModel, rows: readonly number[], gap: number): TableModel {
  const order = orderWithBlockAt(rowCount(model), rows, Math.max(gap, 1));
  return { ...model, cells: order.map((row) => model.cells[row]!) };
}

/** Zieht Spalten samt Ausrichtung als Block vor die Spalte `gap`. */
export function moveColumnsTo(
  model: TableModel,
  columns: readonly number[],
  gap: number,
): TableModel {
  const order = orderWithBlockAt(columnCount(model), columns, gap);
  return {
    cells: model.cells.map((row) => order.map((column) => row[column]!)),
    align: order.map((column) => model.align[column]!),
  };
}

/** Nur die Zellen dieser Zeilen und Spalten; die erste davon wird zur Kopfzeile. */
export function pickCells(
  model: TableModel,
  rows: readonly number[],
  columns: readonly number[],
): TableModel {
  return {
    cells: rows.map((row) => columns.map((column) => model.cells[row]?.[column] ?? '')),
    align: columns.map((column) => model.align[column] ?? null),
  };
}

/** Schreibt einen Block von Zellen ab einer Stelle; wo die Tabelle endet, wächst sie mit. */
export function pasteCells(
  model: TableModel,
  row: number,
  column: number,
  block: readonly (readonly string[])[],
): TableModel {
  const width = Math.max(0, ...block.map((cells) => cells.length));
  const rows = Math.max(rowCount(model), row + block.length);
  const columns = Math.max(columnCount(model), column + width);
  const pasted = (r: number, c: number) => block[r - row]?.[c - column];
  return {
    cells: Array.from({ length: rows }, (_, r) =>
      Array.from({ length: columns }, (_, c) => pasted(r, c) ?? model.cells[r]?.[c] ?? ''),
    ),
    align: Array.from({ length: columns }, (_, c) => model.align[c] ?? null),
  };
}

export function setAlign(
  model: TableModel,
  columns: Iterable<number>,
  align: TableAlign,
): TableModel {
  const set = new Set(columns);
  return { ...model, align: model.align.map((old, index) => (set.has(index) ? align : old)) };
}

export function setCell(model: TableModel, row: number, column: number, text: string): TableModel {
  if (model.cells[row]?.[column] === undefined) return model;
  return {
    ...model,
    cells: model.cells.map((cells, index) =>
      index === row ? cells.map((cell, at) => (at === column ? text : cell)) : cells,
    ),
  };
}

function insertAt<T>(list: readonly T[], at: number, items: readonly T[]): T[] {
  return [...list.slice(0, at), ...items, ...list.slice(at)];
}

/** Wiederholt Zeilen (ab 1) als Block hinter der letzten von ihnen. */
export function duplicateRows(model: TableModel, rows: Iterable<number>): TableModel {
  const source = [...new Set(rows)]
    .filter((row) => row >= 1 && row < model.cells.length)
    .sort((a, b) => a - b);
  if (source.length === 0) return model;
  const copies = source.map((row) => model.cells[row]!);
  return { ...model, cells: insertAt(model.cells, source.at(-1)! + 1, copies) };
}

/** Wiederholt Spalten samt Ausrichtung als Block rechts neben der letzten von ihnen. */
export function duplicateColumns(model: TableModel, columns: Iterable<number>): TableModel {
  const source = [...new Set(columns)]
    .filter((column) => column >= 0 && column < columnCount(model))
    .sort((a, b) => a - b);
  if (source.length === 0) return model;
  const copy = <T>(list: readonly T[]): T[] =>
    insertAt(
      list,
      source.at(-1)! + 1,
      source.map((column) => list[column]!),
    );
  return { cells: model.cells.map(copy), align: copy(model.align) };
}

/** Leert die Zellen, für die `matches` zutrifft; Zeilen und Spalten bleiben stehen. */
export function clearCells(
  model: TableModel,
  matches: (row: number, column: number) => boolean,
): TableModel {
  return {
    ...model,
    cells: model.cells.map((cells, row) =>
      cells.map((cell, column) => (matches(row, column) ? '' : cell)),
    ),
  };
}

const PLAIN_NUMBER = /^\d+(?:[.,]\d+)?$/;
/** Tausender in Dreiergruppen mit gleichem Trennzeichen, dahinter Nachkommastellen mit anderem. */
const GROUPED_NUMBER = /^[1-9]\d{0,2}([.,'\s])\d{3}(?:\1\d{3})*((?!\1)[.,]\d+)?$/;

/**
 * Zahl in einer Zelle, auch mit Vorzeichen, Währung oder Prozent; `null` für alles andere, etwa ein
 * Datum. `1.200` ist je nach Sprache tausendzweihundert oder eins Komma zwei; nur dort entscheidet
 * `decimal`, sonst ist die Schreibweise eindeutig.
 */
export function parseCellNumber(text: string, decimal: ',' | '.'): number | null {
  const match = /^[€$£]?\s*([-−+]?)\s*(\d(?:[\d.,'\s]*\d)?)\s*[%‰€$£]?$/.exec(text.trim());
  if (!match) return null;
  let digits = match[2]!;
  const grouped = GROUPED_NUMBER.exec(digits);
  const separator = grouped?.[1];
  const ambiguous = separator === decimal && digits.split(separator).length === 2 && !grouped?.[2];
  if (separator !== undefined && !ambiguous) digits = digits.split(separator).join('');
  else if (!PLAIN_NUMBER.test(digits)) return null;
  const value = Number(digits.replace(',', '.'));
  return match[1] === '-' || match[1] === '−' ? -value : value;
}

/** Schreibweisen eines Datums am Anfang einer Zelle; `a` und `b` sind Tag und Monat oder umgekehrt. */
const DATES: readonly RegExp[] = [
  /^(?<year>\d{4})-(?<month>\d{1,2})-(?<day>\d{1,2})/,
  /^(?<day>\d{1,2})\.\s?(?<month>\d{1,2})\.\s?(?<year>\d{4})/,
  // Zweistellige Jahre nur so, sonst gälte auch die Nummer `1.2.10` als Datum.
  /^(?<day>\d{2})\.(?<month>\d{2})\.(?<year>\d{2})/,
  /^(?<a>\d{1,2})\/(?<b>\d{1,2})\/(?<year>\d{4}|\d{2})/,
  /^(?<day>\d{1,2})\.?\s*(?<name>\p{L}{3,})\.?,?\s+(?<year>\d{4})/u,
  /^(?<name>\p{L}{3,})\.?\s+(?<day>\d{1,2})(?:st|nd|rd|th)?,?\s+(?<year>\d{4})/u,
];
const TIME = /^(?:T|,?\s+)(\d{1,2}):(\d{2})(?!\d)/;
// check:texts Daten: Wochentage vor einem Datum in einer Zelle.
const WEEKDAY =
  /^(?:(?:Mo|Di|Mi|Do|Fr|Sa|So)(?:\p{L}*tag|\p{L}*woch|nnabend)?|(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs?)?|Fri|Sat(?:ur)?|Sun)(?:day)?)[.,]*\s+(?=[\d\p{L}])/iu;
// check:texts Daten: Monate in Tabellen, in allen Sprachen.
const MONTHS: readonly (readonly string[])[] = [
  ['januar', 'jänner', 'january'],
  ['februar', 'february'],
  ['märz', 'mrz', 'march'],
  ['april'],
  ['mai', 'may'],
  ['juni', 'june'],
  ['juli', 'july'],
  ['august'],
  ['september'],
  ['oktober', 'october'],
  ['november'],
  ['dezember', 'december'],
];

/** Monat ab 1 zu seinem Namen, auch abgekürzt; 0, wenn es keiner ist. */
function monthOf(name: string): number {
  const wanted = name.toLowerCase();
  return MONTHS.findIndex((names) => names.some((month) => month.startsWith(wanted))) + 1;
}

/**
 * Datum am Anfang einer Zelle, auch hinter einem Wochentag, als Zahl zum Vergleichen; `null` für
 * alles andere und für Tage, die es nicht gibt. Ob `03/12/2026` der 3. Dezember oder der 12. März
 * ist, sagt `monthFirst`.
 */
export function parseCellDate(text: string, monthFirst: boolean): number | null {
  const source = text.trim().replace(WEEKDAY, '');
  for (const pattern of DATES) {
    const match = pattern.exec(source);
    const rest = source.slice(match?.[0].length);
    if (!match?.groups || /^\.?\d/.test(rest)) continue;
    const { year = '', name, a, b } = match.groups;
    const day = Number(match.groups['day'] ?? (monthFirst ? b : a));
    const month = name ? monthOf(name) : Number(match.groups['month'] ?? (monthFirst ? a : b));
    const date = new Date(Date.UTC(Number(year.padStart(4, '20')), month - 1, day));
    // Den 31. Februar nähme JavaScript als 3. März.
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    const [, hours = 0, minutes = 0] = TIME.exec(rest) ?? [];
    return date.getTime() + (Number(hours) * 60 + Number(minutes)) * 60_000;
  }
  return null;
}

/** Ob in einer Spalte mit `03/12/2026` der Monat vorn steht; ein Tag über 12 verrät es. */
function hasMonthFirst(texts: readonly string[], fallback: boolean): boolean {
  const pairs = texts.flatMap((text) => {
    const match = /^(\d{1,2})\/(\d{1,2})\/\d/.exec(text.replace(WEEKDAY, ''));
    return match ? [[Number(match[1]), Number(match[2])] as const] : [];
  });
  if (pairs.some(([first]) => first > 12)) return false;
  return fallback || pairs.some(([, second]) => second > 12);
}

export interface ColumnOrder {
  readonly descending: boolean;
  /** Vergleich zweier Texte in der Sprache der Oberfläche. */
  readonly compare: (a: string, b: string) => number;
  /** Dezimalzeichen der Sprache, siehe `parseCellNumber`. */
  readonly decimal: ',' | '.';
  /** Ob in `03/12/2026` der Monat vorn steht, solange die Spalte es nicht selbst verrät. */
  readonly monthFirst?: boolean;
  /** Der sichtbare Text einer Zelle, damit `**Zeta**` nicht unter dem Sternchen steht. */
  readonly textOf?: (cell: string) => string;
}

/**
 * Ordnet die Zeilen nach einer Spalte; die Kopfzeile bleibt oben. Zahlen zählen nach ihrem Wert,
 * Datumsangaben nach dem Tag; erst kommen Zahlen, dann Daten, dann Texte. Leere Zellen stehen in
 * beiden Richtungen am Ende. Gleiches behält seine Reihenfolge.
 */
export function sortByColumn(model: TableModel, column: number, order: ColumnOrder): TableModel {
  const [header, ...rows] = model.cells;
  if (!header || column < 0 || column >= columnCount(model)) return model;
  const { compare, decimal, textOf = (cell: string) => cell } = order;
  const texts = rows.map((row) => textOf(row[column] ?? '').trim());
  const monthFirst = hasMonthFirst(texts, order.monthFirst ?? false);
  const keyed = rows.map((row, index) => {
    const text = texts[index]!;
    const number = parseCellNumber(text, decimal);
    const value = number ?? parseCellDate(text, monthFirst);
    return { row, text, value: value ?? 0, kind: number !== null ? 0 : value !== null ? 1 : 2 };
  });
  const direction = order.descending ? -1 : 1;
  keyed.sort((a, b) => {
    if (a.text === '' || b.text === '') return Number(a.text === '') - Number(b.text === '');
    if (a.kind !== b.kind) return direction * (a.kind - b.kind);
    return direction * (a.kind === 2 ? compare(a.text, b.text) : a.value - b.value);
  });
  return { ...model, cells: [header, ...keyed.map(({ row }) => row)] };
}

/**
 * Die Tabelle als Text mit Tabulatoren, wie ihn Tabellenkalkulationen einfügen. Ein Tabulator oder
 * Umbruch in einer Zelle verschöbe die Spalten und wird ein Leerzeichen.
 */
export function toTabSeparated(
  model: TableModel,
  textOf: (cell: string) => string = (cell) => cell,
): string {
  return model.cells
    .map((row) => row.map((cell) => textOf(cell).replace(/\s+/g, ' ').trim()).join('\t'))
    .join('\n');
}
