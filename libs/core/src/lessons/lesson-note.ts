import {
  currentLanguage,
  currentProfile,
  DEFAULT_PROFILE,
  hasOwnTerms,
  inEveryLanguage,
  knownProfiles,
  LANGUAGES,
  newVaultWords,
  vaultWords,
  type Language,
  type Profile,
  type VaultWords,
} from '@mycel/i18n';
import type { PendingDates } from './calendar-dates';
import {
  isOwnKind,
  MATERIAL_KINDS,
  ownKindName,
  ownKinds,
  type ByKind,
  type MaterialKind,
} from './material-kinds';
import { parseDay } from './material-name';
import { perProfiles, wordsPattern } from './own-words';

/**
 * Namen der Notiz, in der ein Ordner festhält, was Dateinamen nicht sagen, je Sprache einer. Gibt es
 * mehrere, gilt der erste; die Kommentare nennen sie überall `Termine.md`.
 */
export const LESSON_NOTE_NAMES: readonly string[] = inEveryLanguage(
  ({ lessonNote }) => `${lessonNote}.md`,
);

/** Name für eine neue solche Notiz, in der Sprache der Oberfläche. */
export function newLessonNoteName(): string {
  return `${newVaultWords().lessonNote}.md`;
}

/** Eine Zeile der Tabelle in `Termine.md`. */
export interface LessonNoteRow {
  /** Nummer des Termins; `null` in der Zeile für Dateien, die zu keinem gehören. */
  readonly number: number | null;
  readonly date: string | null;
  readonly topic: string;
  /**
   * Linkziele je Art, wie sie in der Zelle stehen (ohne Klammern und Alias); eigene Spalten nur, wenn
   * die Tabelle sie hat.
   */
  readonly links: Readonly<ByKind<readonly string[]>>;
}

export interface LessonNote {
  readonly rows: readonly LessonNoteRow[];
  /**
   * Tag der Prüfung oder Frist aus der Eigenschaft `klausur`, `exam`, `frist`, `deadline` oder dem
   * eigenen Wort eines Profils.
   */
  readonly exam: string | null;
}

/** Was in eine neue `Termine.md` vorab hineinkommt. */
export interface LessonNoteDraftRow {
  readonly number: number;
  readonly date: string | null;
  readonly topic: string;
}

type Column = 'number' | 'date' | 'topic' | MaterialKind;

const isMaterial = (column: Column): column is MaterialKind =>
  column !== 'number' && column !== 'date' && column !== 'topic';

/** Woran die Spalten je Sprache zu erkennen sind. */
const COLUMN_PATTERNS: Readonly<Record<Language, readonly (readonly [Column, RegExp])[]>> = {
  de: [
    ['number', /^(?:termin|nr\.?|nummer)$/i],
    ['date', /^(?:datum|tag)$/i],
    ['topic', /^(?:thema|titel|inhalt)$/i],
    ['script', /^(?:skripte?|folien|präsentation(?:en)?)$/i],
    ['notes', /^(?:mitschrift(?:en)?|notiz(?:en)?|protokolle?)$/i],
    ['summary', /^zusammenfassung(?:en)?$/i],
    ['exercise', /^(?:übung(?:en)?|aufgaben?)$/i],
  ],
  en: [
    ['number', /^(?:session|lesson|lecture|no\.?|number)$/i],
    ['date', /^(?:date|day)$/i],
    ['topic', /^(?:topic|title|content)$/i],
    ['script', /^(?:slides?|scripts?|presentations?)$/i],
    ['notes', /^(?:notes?|minutes)$/i],
    ['summary', /^(?:summary|summaries)$/i],
    ['exercise', /^(?:exercises?|worksheets?|tasks?)$/i],
  ],
};

/** Steht statt einer Nummer in der Zeile für Dateien ohne Termin. */
const NO_LESSON = '–';
/** Die Eigenschaft mit dem Tag der Prüfung oder der Frist, auch mit den Begriffen aller Profile. */
const examLine = perProfiles((known) => {
  const own = known
    .filter(hasOwnTerms)
    .flatMap((profile) => LANGUAGES.map((language) => vaultWords(language, profile).exam));
  // check:texts Daten: Namen von Eigenschaften in Notizen.
  const names = ['klausur', 'prüfung', 'exam', 'frist', 'deadline', ...own];
  return new RegExp(String.raw`^(?:${names.join('|')})\s*:(.*)$`, 'iu');
});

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

function plainName(name: string): string {
  return name.normalize('NFC').replace(/[*_]/g, '').trim();
}

function columnIn(name: string, language: Language): Column | null {
  const plain = plainName(name);
  return COLUMN_PATTERNS[language].find(([, pattern]) => pattern.test(plain))?.[0] ?? null;
}

/** Je Profil mit eigenen Begriffen oder Spalten, woran diese zu erkennen sind. */
const ownColumns = perProfiles((known) => {
  const patternOf = (kind: MaterialKind, names: readonly string[]) => {
    const words = names.map((name) => name.normalize('NFC').trim().toLowerCase()).filter(Boolean);
    return [kind, new RegExp(`^${wordsPattern(words)}$`, 'iu')] as const;
  };
  return new Map(
    known
      .filter((profile) => hasOwnTerms(profile) || profile.columns)
      .map((profile) => {
        const words = LANGUAGES.map((language) => vaultWords(language, profile).lessonColumns);
        // Ohne eigene Begriffe heißen die übrigen Spalten wie in der Vorlage, und die kennt jeder.
        const standard = hasOwnTerms(profile) ? MATERIAL_KINDS : [];
        const patterns = [
          ...standard.map((kind) =>
            patternOf(
              kind,
              words.map((columns) => columns[kind]),
            ),
          ),
          ...ownKinds(profile).map(([kind, name]) => patternOf(kind, [name])),
        ];
        return [profile, patterns] as const;
      }),
  );
});

/** Welche Spalte ein Name meint; `profiles` sagt, wessen eigene Begriffe zuerst zählen. */
function columnOf(name: string, profiles: readonly Profile[]): Column | null {
  const plain = plainName(name);
  // Ein eigener Begriff darf „_“ enthalten; `plainName` hält es für Formatierung.
  const written = name.normalize('NFC').trim();
  const own = ownColumns();
  const ownColumnIn = (profile: Profile, accepts: (kind: MaterialKind) => boolean = () => true) =>
    own
      .get(profile)
      ?.find(([kind, each]) => accepts(kind) && (each.test(plain) || each.test(written)))?.[0];
  for (const profile of profiles) {
    const column = ownColumnIn(profile);
    if (!column) continue;
    if (!isOwnKind(column)) return column;
    // Jedes Profil hat für „Rechnung“ einen eigenen Schlüssel; es ist trotzdem dieselbe Spalte.
    for (const each of knownProfiles()) {
      const same = ownColumnIn(each, isOwnKind);
      if (same) return same;
    }
  }
  for (const language of LANGUAGES) {
    const column = columnIn(name, language);
    if (column) return column;
  }
  return null;
}

/**
 * In welcher Sprache die Notiz geschrieben ist; Neues darin folgt ihr statt der Oberfläche. Das sagen
 * die Spalten, ohne Tabelle Eigenschaft und Überschrift.
 */
function languageOf(lines: readonly string[], header: readonly string[] | null): Language {
  const own = knownProfiles().flatMap(({ terms = {}, columns = {} }) => [
    ...MATERIAL_KINDS.map((kind) => terms[kind]),
    ...Object.values(columns),
  ]);
  // Eigene Begriffe und Spalten sind in jeder Sprache gleich und sagen nichts über sie.
  const telling = header?.filter((name) => !own.some((term) => term && isSameName(term, name)));
  const evidence = (language: Language): number => {
    if (telling) return telling.filter((name) => columnIn(name, language)).length;
    const exams = knownProfiles()
      .map((profile) => vaultWords(language, profile).exam)
      .join('|');
    const { lessonNote } = vaultWords(language, DEFAULT_PROFILE);
    const start = new RegExp(`^(?:(?:${exams})\\s*:|#\\s+${lessonNote}\\s*$)`, 'i');
    return lines.filter((line) => start.test(line)).length;
  };
  const current = currentLanguage();
  return LANGUAGES.reduce(
    (best, language) => (evidence(language) > evidence(best) ? language : best),
    current,
  );
}

function isSameName(a: string, b: string): boolean {
  return plainName(a).toLowerCase() === plainName(b).toLowerCase();
}

/**
 * Alle bekannten Profile, vorn das, aus dem Spalten und Eigenschaft der Notiz stammen. Sagen die
 * nichts, ist es das Profil des Vaults.
 */
function likelyProfiles(
  lines: readonly string[],
  columnNames: readonly string[] | null,
): readonly Profile[] {
  const language = languageOf(lines, columnNames);
  const header = (columnNames ?? []).map((name) => name.normalize('NFC').toLowerCase());
  const evidence = (profile: Profile): number => {
    const { exam, lessonColumns } = vaultWords(language, profile);
    const columns = [...Object.values(lessonColumns), ...Object.values(profile.columns ?? {})].map(
      (name) => name.normalize('NFC').trim().toLowerCase(),
    );
    const start = new RegExp(`^${exam}\\s*:`, 'i');
    return (
      header.filter((name) => columns.includes(name)).length +
      Number(lines.some((line) => start.test(line.normalize('NFC'))))
    );
  };
  return knownProfiles()
    .map((profile) => ({ profile, score: evidence(profile) }))
    .sort((a, b) => b.score - a.score)
    .map(({ profile }) => profile);
}

/**
 * Die Wörter, mit denen die Notiz weitergeht: in ihrer Sprache und mit den Begriffen des Profils,
 * aus dem sie stammt.
 */
function wordsOf(lines: readonly string[], table: Table | null): VaultWords {
  const header = table?.header ?? null;
  return vaultWords(languageOf(lines, header), likelyProfiles(lines, header)[0]!);
}

/** Die erste Tabelle mit einer Spalte „Termin“ oder „Session“. */
function findTable(lines: readonly string[]): Table | null {
  for (let start = 0; start + 1 < lines.length; start++) {
    if (!lines[start]!.includes('|') || !/^[\s|:-]*-[\s|:-]*$/.test(lines[start + 1]!)) continue;
    const header = splitCells(lines[start]!);
    const profiles = ownColumns().size > 0 ? likelyProfiles(lines, header) : [];
    const columns = new Map<Column, number>();
    header.forEach((name, index) => {
      const column = columnOf(name, profiles);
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
  const match = /^(?:(?:termin|session|lesson|lecture)\s*)?(\d{1,3})\.?$/i.exec(text);
  return match ? Number(match[1]) : undefined;
}

function frontmatterEnd(lines: readonly string[]): number {
  if (lines[0]?.trim() !== '---') return 0;
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
  return end === -1 ? 0 : end;
}

function examIn(lines: readonly string[]): string | null {
  for (const line of lines.slice(1, frontmatterEnd(lines))) {
    const match = examLine().exec(line.normalize('NFC'));
    const day = match && parseDay(match[1]!);
    if (day) return day;
  }
  return null;
}

/** Liest `Termine.md`. Ohne Tabelle mit einer Spalte „Termin“ bleiben die Zeilen leer. */
export function parseLessonNote(text: string): LessonNote {
  const lines = text.split(/\r?\n/);
  const table = findTable(lines);
  const own = [...(table?.columns.keys() ?? [])].filter(isOwnKind);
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
        ...Object.fromEntries(own.map((kind) => [kind, linksIn(cell(kind))])),
      },
    });
  }
  return { rows, exam: examIn(lines) };
}

/** `2026-09-04` als `04.09.2026`. */
export function formatDay(day: string): string {
  return day.split('-').reverse().join('.');
}

/** Ein Tag, wie ihn eine Notiz dieser Sprache schreibt; gelesen werden beide Formen. */
function dayIn(day: string, language: Language): string {
  return language === 'de' ? formatDay(day) : day;
}

function escapeCell(text: string): string {
  return text.replace(/(?<!\\)\|/g, '\\|');
}

function tableLine(cells: readonly string[]): string {
  return `| ${cells.join(' | ')} |`;
}

/** Eine neue `Termine.md` mit den Terminen, die Mycel an den Dateinamen erkannt hat. */
export function createLessonNote(
  rows: readonly LessonNoteDraftRow[],
  language: Language = currentLanguage(),
): string {
  const { exam, lessonNote, lessonColumns } = vaultWords(language, currentProfile());
  const cells = rows.length > 0 ? rows : [{ number: 1, date: null, topic: '' }];
  return [
    '---',
    `${exam}:`,
    '---',
    '',
    `# ${lessonNote}`,
    '',
    tableLine([lessonColumns.number, lessonColumns.date, lessonColumns.topic]),
    tableLine(['---', '---', '---']),
    ...cells.map(({ number, date, topic }) =>
      tableLine([String(number), date ? dayIn(date, language) : '', escapeCell(topic)]),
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
    for (const [column, index] of columns) {
      if (isMaterial(column)) row[index] = withoutLink(row[index] ?? '', isSame);
    }
    return row;
  });
  if (assignment) {
    const { kind } = assignment;
    let column = columns.get(kind);
    if (column === undefined) {
      column = header.length;
      header.push(isOwnKind(kind) ? ownKindName(kind) : wordsOf(lines, table).lessonColumns[kind]);
      columns.set(kind, column);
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
  const language = languageOf(text.split(/\r?\n/), null);
  const added = createLessonNote([], language).split('\n').slice(6, 8).join(newline);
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
  const language = languageOf(lines, table.header);
  const header = [...table.header];
  const rows = table.rows.map((cells): (string | undefined)[] => [...cells]);
  const numberColumn = table.columns.get('number')!;
  let column = table.columns.get('date');
  if (column === undefined) {
    column = header.length;
    header.push(wordsOf(lines, table).lessonColumns.date);
  }
  for (const { number, date } of dates) {
    let row = rows.find((cells) => numberOf(cells[numberColumn]) === number);
    if (!row) {
      row = [];
      row[numberColumn] = String(number);
      rows.splice(rowIndexFor(rows, numberColumn, number), 0, row);
    }
    row[column] = dayIn(date, language);
  }
  return withRows(lines, table, header, rows).join(newline);
}

/** Setzt die Eigenschaft mit der Prüfung oder Frist und legt sie an, wenn sie fehlt. */
function setExam(text: string, exam: string): string {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const end = frontmatterEnd(lines);
  const line = `${wordsOf(lines, findTable(lines)).exam}: ${exam}`;
  if (end === 0) return ['---', line, '---', '', ...lines].join(newline);
  const at = lines.findIndex(
    (each, index) => index > 0 && index < end && examLine().test(each.normalize('NFC')),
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
