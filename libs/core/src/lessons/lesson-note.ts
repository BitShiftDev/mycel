import type { PendingDates } from './calendar-dates';
import { MATERIAL_KINDS, parseDay, type MaterialKind } from './material-name';

/** Name der Notiz, in der ein Ordner festhält, was Dateinamen nicht sagen. */
export const LESSON_NOTE_NAME = 'Termine.md';

/** Eine Zeile der Tabelle in `Termine.md`. */
export interface LessonNoteRow {
  /** Nummer des Termins; `null` in der Zeile für Dateien, die zu keinem gehören. */
  readonly number: number | null;
  readonly date: string | null;
  readonly topic: string;
  /** Linkziele je Art, wie sie in der Zelle stehen (ohne Klammern und Alias). */
  readonly links: Readonly<Record<MaterialKind, readonly string[]>>;
}

export interface LessonNote {
  readonly rows: readonly LessonNoteRow[];
  /** Tag der Prüfung aus der Eigenschaft `klausur`. */
  readonly exam: string | null;
}

/** Was in eine neue `Termine.md` vorab hineinkommt. */
export interface LessonNoteDraftRow {
  readonly number: number;
  readonly date: string | null;
  readonly topic: string;
}

type Column = 'number' | 'date' | 'topic' | MaterialKind;

const COLUMN_NAMES: Readonly<Record<Column, string>> = {
  number: 'Termin',
  date: 'Datum',
  topic: 'Thema',
  script: 'Skript',
  notes: 'Mitschrift',
  summary: 'Zusammenfassung',
  exercise: 'Übung',
};
const COLUMN_PATTERNS: readonly (readonly [Column, RegExp])[] = [
  ['number', /^(?:termin|nr\.?|nummer)$/i],
  ['date', /^(?:datum|tag)$/i],
  ['topic', /^(?:thema|titel|inhalt)$/i],
  ['script', /^(?:skripte?|folien)$/i],
  ['notes', /^(?:mitschrift(?:en)?|notiz(?:en)?)$/i],
  ['summary', /^zusammenfassung(?:en)?$/i],
  ['exercise', /^übung(?:en)?$/i],
];

/** Steht statt einer Nummer in der Zeile für Dateien ohne Termin. */
const NO_LESSON = '–';
/** Die Eigenschaft mit dem Tag der Prüfung. */
const EXAM_LINE = /^(?:klausur|prüfung)\s*:(.*)$/i;

interface Table {
  /** Erste Zeile und Zeile hinter der Tabelle. */
  readonly start: number;
  readonly end: number;
  readonly header: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly columns: ReadonlyMap<Column, number>;
}

/** Zellen einer Tabellenzeile; `\|` trennt nicht. */
function splitCells(line: string): string[] {
  const inner = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');
  return inner.split(/(?<!\\)\|/).map((cell) => cell.trim());
}

function columnOf(name: string): Column | null {
  const plain = name.normalize('NFC').replace(/[*_]/g, '').trim();
  return COLUMN_PATTERNS.find(([, pattern]) => pattern.test(plain))?.[0] ?? null;
}

/** Die erste Tabelle mit einer Spalte „Termin“. */
function findTable(lines: readonly string[]): Table | null {
  for (let start = 0; start + 1 < lines.length; start++) {
    if (!lines[start]!.includes('|') || !/^[\s|:-]*-[\s|:-]*$/.test(lines[start + 1]!)) continue;
    const header = splitCells(lines[start]!);
    const columns = new Map<Column, number>();
    header.forEach((name, index) => {
      const column = columnOf(name);
      if (column && !columns.has(column)) columns.set(column, index);
    });
    if (!columns.has('number')) continue;
    let end = start + 2;
    while (end < lines.length && lines[end]!.includes('|')) end++;
    return { start, end, header, rows: lines.slice(start + 2, end).map(splitCells), columns };
  }
  return null;
}

const LINK = /!?\[\[((?:[^\]\\|]|\\(?!\|))+?)(?:\\?\|[^\]]*)?\]\]/g;

function linksIn(cell: string): string[] {
  return [...cell.matchAll(LINK)].map(([, target]) => target!.split('#')[0]!.trim());
}

/** Nummer einer Zeile; `null` für „–“ und leer, `undefined`, wenn dort etwas anderes steht. */
function numberOf(cell: string | undefined): number | null | undefined {
  const text = (cell ?? '').trim();
  if (text === '' || /^[–—-]$/.test(text)) return null;
  const match = /^(?:termin\s*)?(\d{1,3})\.?$/i.exec(text);
  return match ? Number(match[1]) : undefined;
}

function frontmatterEnd(lines: readonly string[]): number {
  if (lines[0]?.trim() !== '---') return 0;
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
  return end === -1 ? 0 : end;
}

function examIn(lines: readonly string[]): string | null {
  for (const line of lines.slice(1, frontmatterEnd(lines))) {
    const match = EXAM_LINE.exec(line.normalize('NFC'));
    if (match) return parseDay(match[1]!);
  }
  return null;
}

/** Liest `Termine.md`. Ohne Tabelle mit einer Spalte „Termin“ bleiben die Zeilen leer. */
export function parseLessonNote(text: string): LessonNote {
  const lines = text.split(/\r?\n/);
  const table = findTable(lines);
  const rows: LessonNoteRow[] = [];
  for (const cells of table?.rows ?? []) {
    const cell = (column: Column) => cells[table!.columns.get(column) ?? -1] ?? '';
    const number = numberOf(cell('number'));
    if (number === undefined) continue;
    rows.push({
      number,
      date: parseDay(cell('date')),
      topic: cell('topic').replaceAll('\\|', '|'),
      links: {
        script: linksIn(cell('script')),
        notes: linksIn(cell('notes')),
        summary: linksIn(cell('summary')),
        exercise: linksIn(cell('exercise')),
      },
    });
  }
  return { rows, exam: examIn(lines) };
}

/** `2026-09-04` als `04.09.2026`. */
export function formatDay(day: string): string {
  return day.split('-').reverse().join('.');
}

function escapeCell(text: string): string {
  return text.replace(/(?<!\\)\|/g, '\\|');
}

function tableLine(cells: readonly string[]): string {
  return `| ${cells.join(' | ')} |`;
}

/** Eine neue `Termine.md` mit den Terminen, die Mycel an den Dateinamen erkannt hat. */
export function createLessonNote(rows: readonly LessonNoteDraftRow[]): string {
  const cells = rows.length > 0 ? rows : [{ number: 1, date: null, topic: '' }];
  return [
    '---',
    'klausur:',
    '---',
    '',
    '# Termine',
    '',
    tableLine([COLUMN_NAMES.number, COLUMN_NAMES.date, COLUMN_NAMES.topic]),
    tableLine(['---', '---', '---']),
    ...cells.map(({ number, date, topic }) =>
      tableLine([String(number), date ? formatDay(date) : '', escapeCell(topic)]),
    ),
    '',
  ].join('\n');
}

/** Wohin eine Datei gehört: zu einem Termin oder ausdrücklich zu keinem (`number: null`). */
export interface LessonAssignment {
  readonly number: number | null;
  readonly kind: MaterialKind;
}

/**
 * Trägt in `Termine.md` ein, wohin eine Datei gehört, und nimmt ihre bisherigen Einträge heraus;
 * mit `null` gilt wieder, was der Dateiname sagt. Alles andere in der Notiz bleibt, wie es ist.
 *
 * `isSame` sagt, ob ein Linkziel aus der Tabelle die Datei meint, `link` ist das neue Linkziel.
 */
export function assignInLessonNote(
  text: string,
  assignment: LessonAssignment | null,
  link: string,
  isSame: (link: string) => boolean,
): string {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const table = findTable(lines);
  if (!table) {
    return assignment ? assignInLessonNote(withTable(text), assignment, link, isSame) : text;
  }

  const header = [...table.header];
  const columns = new Map(table.columns);
  const rows = table.rows.map((cells) => {
    const row = [...cells];
    for (const kind of MATERIAL_KINDS) {
      const index = columns.get(kind);
      if (index !== undefined) row[index] = withoutLink(row[index] ?? '', isSame);
    }
    return row;
  });
  if (assignment) {
    let column = columns.get(assignment.kind);
    if (column === undefined) {
      column = header.length;
      header.push(COLUMN_NAMES[assignment.kind]);
      columns.set(assignment.kind, column);
    }
    const numberColumn = columns.get('number')!;
    let row = rows.find((cells) => numberOf(cells[numberColumn]) === assignment.number);
    if (!row) {
      row = [];
      row[numberColumn] = assignment.number === null ? NO_LESSON : String(assignment.number);
      rows.splice(rowIndexFor(rows, numberColumn, assignment.number), 0, row);
    }
    const before = row[column]?.trim() ?? '';
    row[column] = `${before === '' ? '' : `${before}, `}[[${link}]]`;
  }
  // Die Zeile „–“ gibt es nur, solange etwas darin steht.
  const kept = rows.filter(
    (cells) =>
      numberOf(cells[columns.get('number')!]) !== null ||
      cells.some((cell, index) => index !== columns.get('number') && cell?.trim()),
  );
  return withRows(lines, table, header, kept).join(newline);
}

/** Hängt eine leere Tabelle für Termine an. */
function withTable(text: string): string {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const gap = text === '' || text.endsWith('\n') ? '' : newline;
  const added = createLessonNote([]).split('\n').slice(6, 8).join(newline);
  const separator = text.trim() === '' ? '' : newline;
  return `${text}${gap}${separator}${added}${newline}`;
}

/**
 * Trägt Tage aus dem Kalender in `Termine.md` ein, auch über einen anderen Tag, der dort schon
 * steht. Themen, Links und alles um die Tabelle herum bleiben.
 */
export function setLessonDates(text: string, { rows: dates, exam }: PendingDates): string {
  const dated = dates.length === 0 ? text : setRowDates(text, dates);
  return exam === null ? dated : setExam(dated, exam);
}

function setRowDates(text: string, dates: PendingDates['rows']): string {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const table = findTable(lines);
  if (!table) return setRowDates(withTable(text), dates);
  const header = [...table.header];
  const rows = table.rows.map((cells): (string | undefined)[] => [...cells]);
  const numberColumn = table.columns.get('number')!;
  let column = table.columns.get('date');
  if (column === undefined) {
    column = header.length;
    header.push(COLUMN_NAMES.date);
  }
  for (const { number, date } of dates) {
    let row = rows.find((cells) => numberOf(cells[numberColumn]) === number);
    if (!row) {
      row = [];
      row[numberColumn] = String(number);
      rows.splice(rowIndexFor(rows, numberColumn, number), 0, row);
    }
    row[column] = formatDay(date);
  }
  return withRows(lines, table, header, rows).join(newline);
}

/** Setzt die Eigenschaft `klausur` und legt sie an, wenn sie fehlt. */
function setExam(text: string, exam: string): string {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const end = frontmatterEnd(lines);
  const line = `klausur: ${exam}`;
  if (end === 0) return ['---', line, '---', '', ...lines].join(newline);
  const at = lines.findIndex(
    (each, index) => index > 0 && index < end && EXAM_LINE.test(each.normalize('NFC')),
  );
  if (at === -1) lines.splice(end, 0, line);
  else lines[at] = `${lines[at]!.split(':')[0]}: ${exam}`;
  return lines.join(newline);
}

/** Alle Zeilen der Notiz mit neuem Inhalt der Tabelle. */
function withRows(
  lines: readonly string[],
  table: Table,
  header: readonly string[],
  rows: readonly (readonly (string | undefined)[])[],
): string[] {
  const alignment = splitCells(lines[table.start + 1]!);
  const fill = (cells: readonly (string | undefined)[], empty: string) =>
    header.map((_, index) => cells[index]?.trim() || empty);
  return [
    ...lines.slice(0, table.start),
    tableLine(header),
    tableLine(fill(alignment, '---')),
    ...rows.map((cells) => tableLine(fill(cells, ''))),
    ...lines.slice(table.end),
  ];
}

/** Neue Zeilen kommen nach Nummer geordnet dazwischen, die ohne Nummer ans Ende. */
function rowIndexFor(
  rows: readonly (readonly (string | undefined)[])[],
  column: number,
  number: number | null,
): number {
  if (number === null) return rows.length;
  const index = rows.findIndex((cells) => {
    const other = numberOf(cells[column]);
    return other === null || (other !== undefined && other > number);
  });
  return index === -1 ? rows.length : index;
}

function withoutLink(cell: string, isSame: (link: string) => boolean): string {
  let removed = false;
  const rest = cell.replace(LINK, (match, target: string) => {
    if (!isSame(target.split('#')[0]!.trim())) return match;
    removed = true;
    return '';
  });
  if (!removed) return cell;
  return rest
    .split(/,|<br\s*\/?>/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
}
