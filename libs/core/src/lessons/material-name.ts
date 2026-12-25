import { currentProfile, hasOwnTerms, type Profile } from '@mycel/i18n';
import { ownKinds, type MaterialKind } from './material-kinds';
import { ownWords, perProfiles, versionsOf, wordsPattern } from './own-words';

/** Eine Datei aus Sicht der Ordnerseite; Pfade sind relativ zum Ordner der Seite. */
export interface MaterialFile {
  /** Vault-relativer Pfad, eindeutig. */
  readonly path: string;
  /** Name ohne Endung. */
  readonly basename: string;
  /** Klein geschrieben, ohne Punkt. */
  readonly extension: string;
  /** Unterordner zwischen dem Ordner der Seite und der Datei, von außen nach innen. */
  readonly folders: readonly string[];
}

/** Was Ordner und Dateiname über eine Unterlage verraten. */
export interface MaterialName {
  readonly kind: MaterialKind | null;
  /** Nummer des Termins. */
  readonly number: number | null;
  /** Tag im Dateinamen, als `JJJJ-MM-TT`. */
  readonly date: string | null;
}

/** Höhere Nummern sind keine Termine, sondern etwa Kapitel 40 oder Aufgabe 112. */
const MAX_LESSON_NUMBER = 40;

const SUMMARY_WORDS = /zusammenfassung|summary|summaries/i;
const KIND_WORDS: readonly (readonly [MaterialKind, RegExp])[] = [
  ['summary', SUMMARY_WORDS],
  ['exercise', /[üu]e?bung|aufgabe|arbeitsbl[aä]tt|exercise|worksheet|tutorium|l(?:ö|oe)sung/i],
  ['script', /skript|script|folien|slides/i],
  // „Protokoll 3 Budget“ legt Mycel im Profil „Arbeit“ selbst an. Ohne Nummer am Anfang ist es im
  // Studium eher ein Netzwerkprotokoll.
  ['notes', /mitschrift|notizen|notes|^(?:protokoll|minutes)[\s._-]*\d/i],
];
/** „Vorlesung 3“ heißt die Notiz dazu ebenso wie das Foliendeck; die Endung entscheidet. */
const LECTURE_WORDS =
  /vorlesung|lecture|sitzung|(?<!\p{L})vl(?!\p{L})|(?<!\p{L})(?:session|lesson)[\s._-]*\d|^(?:sessions|lessons)$/iu;

/** Kommt mit {@link Profile.recognizesMeetings} dazu; anderswo nennen diese Wörter meist ein Thema. */
const WORK_KIND_WORDS: readonly (readonly [MaterialKind, RegExp])[] = [
  ['script', /pr(?:ä|ae)sentation|presentation/i],
  ['notes', /protokoll|(?<!\p{L})minutes(?!\p{L})/iu],
];
const MEETING_WORDS = /besprechung|(?<!\p{L})(?:meetings?|jour[\s._-]?fixe|workshops?)(?!\p{L})/iu;

const DATE_PATTERNS: readonly (readonly [RegExp, (match: RegExpExecArray) => string | null])[] = [
  [
    /(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?!\d)/,
    ([, day, month, year]) => isoDate(year!.length === 2 ? `20${year}` : year!, month!, day!),
  ],
  [
    /(?<!\d)(\d{4})([-_. ]?)(\d{2})\2(\d{2})(?!\d)/,
    ([, year, , month, day]) => isoDate(year!, month!, day!),
  ],
];

/** Prüft einen Tag und liefert ihn als `JJJJ-MM-TT`; `null`, wenn es ihn nicht gibt. */
function isoDate(year: string, month: string, day: string): string | null {
  const [y, m, d] = [Number(year), Number(month), Number(day)];
  if (y < 1900 || y > 2200) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

interface Found<T> {
  readonly value: T;
  readonly start: number;
  readonly end: number;
}

function findDate(text: string): Found<string> | null {
  for (const [pattern, read] of DATE_PATTERNS) {
    const match = pattern.exec(text);
    const value = match && read(match);
    if (match && value) {
      return { value, start: match.index, end: match.index + match[0].length };
    }
  }
  return null;
}

/** Liest einen Tag wie `04.09.2026` oder `2026-09-04`, auch mit Text drumherum. */
export function parseDay(text: string): string | null {
  return findDate(text)?.value ?? null;
}

const NUMBER = String.raw`0*(\d{1,2})(?!\d)`;
/** Steht vor oder hinter der Nummer; „Termin“ sagt mehr als „Teil“. */
const LESSON_WORDS = String.raw`termin|vorlesung|vl|sitzung|woche|lecture|week`;
// check:texts Daten: Wörter in Dateinamen.
const PART_WORDS = String.raw`kapitel|kap|einheit|lektion|skript|foliensatz|folien|mitschrift|zusammenfassung|[üu]e?bung(?:sblatt)?|arbeitsblatt|blatt|teil`;
/** Kommen auch in Themen vor („Unit Testing“); nur mit einer Nummer dahinter zählen sie. */
// check:texts Daten: Wörter in Dateinamen.
const AMBIGUOUS_PART_WORDS = String.raw`session|lesson|chapter|unit|part|slides|script|notes|summary|exercise|worksheet|protokoll|minutes|besprechung|meeting`;
const NOT_IN_WORD = String.raw`(?<!\p{L})`;

const NUMBER_PATTERNS: readonly RegExp[] = [
  // „03_Myzel“, „2. Vorlesung“, „10b_Hüte“, „01Sporen“
  new RegExp(String.raw`^${NUMBER}(?:[a-z](?=[\s._-]|$))?`, 'u'),
  new RegExp(String.raw`(?<!\d)${NUMBER}\.\s*(?:${LESSON_WORDS})`, 'iu'),
  new RegExp(String.raw`${NOT_IN_WORD}(?:${LESSON_WORDS})[\s._-]*${NUMBER}`, 'iu'),
  new RegExp(
    String.raw`${NOT_IN_WORD}(?:${PART_WORDS}|${AMBIGUOUS_PART_WORDS})[\s._-]*${NUMBER}`,
    'iu',
  ),
];
/** „Skript II“; nur groß geschrieben, sonst wäre jedes „i“ eine Eins. */
const ROMAN_PATTERN = new RegExp(
  String.raw`(?:[Tt]ermin|[Vv]orlesung|[Kk]apitel|[Ss]kript|[Tt]eil|[Ll]ecture|[Ss]ession|[Ll]esson|[Cc]hapter|[Pp]art)[\s._-]+([IVX]+)(?!\p{L})`,
  'u',
);
/** „Pilzkunde_04“, aber nicht das Ende einer längeren Nummer wie „00000-4“. */
const TRAILING_NUMBER = new RegExp(String.raw`(?<=[^\d\s._-][\s._-]+)${NUMBER}$`, 'u');
/**
 * „Pilzkunde_04_Sporen“ und „Pilzkunde 04 Sporen“: eine Nummer zwischen Fach und Thema. Zwischen
 * Leerzeichen nur mit führender Null, sonst zählte auch „Die 7 Wälder“. Dreistellig wie „PK-021“
 * ist es eine Kennung, kein Termin.
 */
const INNER_NUMBER = new RegExp(
  String.raw`(?<=[^\d\s._-](?:[_-]|[\s._-]+(?=0)))(?:0(?=\d(?!\d)))?(\d{1,2})(?!\d)(?=[\s._-]+\p{L})`,
  'u',
);
/** „Aufgabe 12“ zählt Aufgaben, nicht Termine. */
const COUNTS_SOMETHING_ELSE =
  /(?<!\p{L})(?:aufgaben?|fallstudie|version|nr|tasks?|problems?|case study)[\s._-]*$/iu;
/** „Termin 1-4“ gehört zu keinem einzelnen Termin. */
const RANGE_FOLLOWS = /^\s*[-–]\s*\d/;

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** Ersetzt durch gleich viele Leerzeichen, damit Stellen im Text gültig bleiben. */
function blank(text: string, start: number, end: number): string {
  return text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);
}

/** Der Name ohne Tage und Versionen wie „v2“; die Stellen im Text bleiben gleich. */
export function withoutDateAndVersion(text: string): string {
  let rest = text;
  for (let date = findDate(rest); date; date = findDate(rest)) {
    rest = blank(rest, date.start, date.end);
  }
  return rest.replace(/(?<![\p{L}\d])v\d+(?:\.\d+)*(?!\p{L})/giu, (match) =>
    ' '.repeat(match.length),
  );
}

/** Zusätze am Ende, hinter denen die Nummer stehen kann: „…_04_zusammenfassung“. */
const TRAILING_ADDITIONS =
  /[\s._-]+(?:zusammenfassung|l(?:ö|oe)sung(?:en)?|mitschrift|notizen|protokoll|summary|solutions?|notes|ki|\s)+\s*$/iu;

/** Was Namen mit den eigenen Begriffen der Profile sagen. */
interface OwnPatterns {
  /** Eigene Wörter für Arten, auch eigene Spalten, in der Reihenfolge, in der sie zählen. */
  readonly kinds: readonly (readonly [MaterialKind, RegExp])[];
  readonly meeting: RegExp;
  /** Ob „Zusammenfassung“ im Namen vorgeht; nicht, wenn das Profil damit etwas anderes meint. */
  readonly summaryFirst: boolean;
  /** Notizen, die Mycel in einem anderen Profil angelegt hat, etwa „Bericht 3 Keller“. */
  readonly created: readonly (readonly [MaterialKind, RegExp])[];
  /** Je Stelle in {@link NUMBER_PATTERNS} die Muster, die davor zählen. */
  readonly numbers: ReadonlyMap<number, readonly RegExp[]>;
  readonly addition: RegExp;
  readonly noTopic: RegExp;
  readonly createdAtEnd: RegExp;
}

/**
 * Eigene Begriffe des Profils zählen überall im Namen, auch frühere. Die anderer Profile zählen nur
 * so, wie Mycel sie selbst in Namen schreibt; sonst gehören sie meist zum Thema.
 */
const ownPatterns = perProfiles((known): OwnPatterns | null => {
  if (!known.some((each) => hasOwnTerms(each) || each.columns)) return null;
  const versions = versionsOf(known[0]!, known);
  const words = ownWords(versions);
  const others = ownWords(known.filter((each) => !versions.includes(each)));
  const standard = (['summary', 'exercise', 'script', 'notes'] as const).flatMap((kind) =>
    words && words[kind].length > 0 ? [[kind, words[kind]] as const] : [],
  );
  const [columns, ...formerColumns] = versions.map((version) =>
    ownKinds(version).map(([kind, name]) => [kind, [name.toLowerCase()]] as const),
  );
  const kinds: readonly (readonly [MaterialKind, readonly string[]])[] = [
    ...columns!,
    ...standard,
    // Frühere Namen zählen nur für Spalten, die es noch gibt, und erst nach den heutigen Begriffen.
    ...formerColumns.flat().filter(([kind]) => columns!.some(([current]) => current === kind)),
  ];
  const created = (['summary', 'notes'] as const).map(
    (kind) => [kind, String.raw`^(?:${wordsPattern(others?.[kind] ?? [])})[\s._-]*`] as const,
  );
  const meeting = words?.meeting ?? [];
  const all = [...meeting, ...kinds.flatMap(([, each]) => each)];
  // „Aufgabe 12“ zählt auch als eigener Begriff keine Termine.
  const counting = kinds
    .flatMap(([, each]) => each)
    .filter((word) => !COUNTS_SOMETHING_ELSE.test(word));
  return {
    kinds: kinds.map(([kind, each]) => [kind, new RegExp(wordsPattern(each, true), 'iu')]),
    meeting: new RegExp(wordsPattern(meeting, true), 'iu'),
    summaryFirst:
      kinds.length > 0 && !kinds.some(([, each]) => each.some((word) => SUMMARY_WORDS.test(word))),
    created: created.map(([kind, start]) => [kind, new RegExp(String.raw`${start}\d`, 'iu')]),
    numbers: new Map([
      [1, [new RegExp(String.raw`(?<!\d)${NUMBER}\.\s*${wordsPattern(meeting, true)}`, 'iu')]],
      [2, [new RegExp(String.raw`${wordsPattern(meeting, true)}[\s._-]*${NUMBER}`, 'iu')]],
      [
        3,
        [
          new RegExp(String.raw`${wordsPattern(counting, true)}[\s._-]*${NUMBER}`, 'iu'),
          ...created.map(([, start]) => new RegExp(`${start}${NUMBER}`, 'iu')),
        ],
      ],
    ]),
    addition: new RegExp(String.raw`[\s._-]+${wordsPattern(all)}\s*$`, 'iu'),
    noTopic: new RegExp(String.raw`${wordsPattern(all)}(?:\s*\d{1,2})?(?![\p{L}\d])`, 'giu'),
    createdAtEnd: new RegExp(created.map(([, start]) => `${start}$`).join('|'), 'iu'),
  };
});

function findNumber(basename: string): Found<number> | null {
  const text = withoutDateAndVersion(basename);
  const found = (match: RegExpExecArray, value: number): Found<number> | null => {
    const digits = match[1]!;
    const start = match.index + match[0].lastIndexOf(digits);
    const end = start + digits.length;
    if (RANGE_FOLLOWS.test(text.slice(end))) return null;
    if (value < 1 || value > MAX_LESSON_NUMBER) return null;
    return { value, start, end };
  };
  const own = ownPatterns();
  for (const [index, usual] of NUMBER_PATTERNS.entries()) {
    for (const pattern of [...(own?.numbers.get(index) ?? []), usual]) {
      const match = pattern.exec(text);
      if (match) return found(match, Number(match[1]));
    }
  }
  const roman = ROMAN_PATTERN.exec(text);
  if (roman && ROMAN.includes(roman[1]!)) return found(roman, ROMAN.indexOf(roman[1]!) + 1);
  const head = (own ? text.replace(own.addition, '') : text)
    .replace(TRAILING_ADDITIONS, '')
    .trimEnd();
  const loose = TRAILING_NUMBER.exec(head) ?? INNER_NUMBER.exec(head);
  if (!loose || COUNTS_SOMETHING_ELSE.test(head.slice(0, loose.index))) return null;
  return found(loose, Number(loose[1]));
}

/** Nummer des Termins, die ein Name nennt, unabhängig davon, was für eine Datei es ist. */
export function lessonNumberIn(basename: string): number | null {
  return findNumber(basename.normalize('NFC'))?.value ?? null;
}

const SLIDE_EXTENSIONS = new Set(['pdf', 'ppt', 'pptx', 'odp', 'key']);
/** Bilder neben den Unterlagen sind Anhänge von Notizen. */
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'bmp']);

/**
 * Die Art, die ein Name nennt, zuerst nach den eigenen Begriffen des Profils. Bei „Vorlesung“,
 * „Besprechung“ und dem eigenen Wort dafür entscheidet die Endung.
 */
export function kindOfName(name: string, extension: string): MaterialKind | null {
  const { recognizesMeetings } = currentProfile();
  const own = ownPatterns();
  if (own) {
    // „Zusammenfassung Bericht 3“ fasst den Bericht zusammen.
    if (own.summaryFirst && SUMMARY_WORDS.test(name)) return 'summary';
    for (const [kind, words] of own.kinds) if (words.test(name)) return kind;
  }
  for (const [kind, words] of KIND_WORDS) if (words.test(name)) return kind;
  if (recognizesMeetings)
    for (const [kind, words] of WORK_KIND_WORDS) if (words.test(name)) return kind;
  for (const [kind, start] of own?.created ?? []) if (start.test(name)) return kind;
  const isMeeting =
    LECTURE_WORDS.test(name) ||
    (recognizesMeetings && MEETING_WORDS.test(name)) ||
    own?.meeting.test(name);
  if (!isMeeting) return null;
  return SLIDE_EXTENSIONS.has(extension) ? 'script' : 'notes';
}

/** Ob ein Ordner für eine Art von Unterlagen da ist, etwa „Skripte“ oder „Vorlesungen“. */
export function isMaterialFolder(name: string): boolean {
  return kindOfName(name.normalize('NFC'), 'md') !== null;
}

/**
 * Liest Art, Nummer und Tag einer Unterlage aus ihrem Namen. Liegt sie in einem Unterordner, sagt
 * der die Art: Was in „Klausur“ liegt, gehört zu keinem Termin, auch wenn es „Übung 3“ heißt.
 */
export function readMaterialName(file: MaterialFile): MaterialName {
  // macOS zerlegt Umlaute in Dateinamen; ohne NFC fände „Übung“ sich dort nicht.
  const basename = file.basename.normalize('NFC');
  const [outer] = file.folders;
  const kind = IMAGE_EXTENSIONS.has(file.extension)
    ? null
    : kindOfName(outer?.normalize('NFC') ?? basename, file.extension);
  if (kind === null) return { kind: null, number: null, date: null };
  return {
    kind,
    number: findNumber(basename)?.value ?? null,
    date: findDate(basename)?.value ?? null,
  };
}

/** Name mit Platzhaltern statt Nummer und Tag; Grundlage für Namen neuer Notizen. */
export interface NamePattern {
  /** `{n}` steht für die Nummer, `{d}` für den Tag. */
  readonly pattern: string;
  /** Stellen der Nummer, mit führenden Nullen aufgefüllt. */
  readonly digits: number;
  /** Tag und Monat zweistellig (`04.09.2026`). */
  readonly paddedDate: boolean;
}

/** Zerlegt einen Namen in sein Muster; `null` ohne Nummer. */
export function namePattern(basename: string): NamePattern | null {
  const name = basename.normalize('NFC');
  const number = findNumber(name);
  if (!number) return null;
  const date = findDate(name);
  // Von hinten ersetzen, damit die vordere Stelle gültig bleibt.
  const parts = [
    { start: number.start, end: number.end, text: '{n}' },
    ...(date ? [{ start: date.start, end: date.end, text: '{d}' }] : []),
  ].sort((a, b) => b.start - a.start);
  let pattern = name;
  for (const { start, end, text } of parts) {
    pattern = pattern.slice(0, start) + text + pattern.slice(end);
  }
  // Führende Nullen gehören zur Nummer, stehen aber davor.
  const zeros = /0*(?=\{n\})/.exec(pattern)?.[0].length ?? 0;
  pattern = pattern.replace(/0*\{n\}/, '{n}');
  return {
    pattern,
    digits: zeros > 0 ? zeros + (number.end - number.start) : 1,
    paddedDate: date === null || /^\d{2}\.\d{2}\.|^\d{4}/.test(name.slice(date.start, date.end)),
  };
}

/** Wörter, die Art oder Reihenfolge nennen und deshalb kein Thema sind. */
// check:texts Daten: Wörter in Dateinamen.
const NO_TOPIC = new RegExp(
  String.raw`(?<!\p{L})(?:${LESSON_WORDS}|${PART_WORDS}|vorlesungen|slides|script|notizen|notes|summary|ki)(?:\s*\d{1,2})?(?![\p{L}\d])`,
  'giu',
);

/** Dasselbe für die Wörter, die nur mit {@link Profile.recognizesMeetings} eine Art nennen. */
// check:texts Daten: Wörter in Dateinamen.
const NO_WORK_TOPIC =
  /(?<!\p{L})(?:besprechung(?:en)?|meetings?|protokolle?|minutes|pr(?:ä|ae)sentation(?:en)?|presentations?)(?!\p{L})/giu;

/** „Unit 3 Sporen“ ohne die Nummer. */
const AMBIGUOUS_PART_AT_END = new RegExp(
  String.raw`${NOT_IN_WORD}(?:${AMBIGUOUS_PART_WORDS})[\s._-]*$`,
  'iu',
);

/** Ersetzt Wörter, die nur Art oder Reihenfolge nennen, durch Leerzeichen. */
export function withoutKindWords(text: string): string {
  const own = ownPatterns();
  const rest = (own ? text.replace(own.noTopic, ' ') : text).replace(NO_TOPIC, ' ');
  return currentProfile().recognizesMeetings ? rest.replace(NO_WORK_TOPIC, ' ') : rest;
}

/** Was vom Namen einer Unterlage als Thema übrig bleibt; leer, wenn nichts bleibt. */
export function topicOf(basename: string, folderName: string): string {
  let rest = basename.normalize('NFC');
  const number = findNumber(rest);
  if (number) {
    const before = rest.slice(0, number.start).replace(/(?<=^|[\s._-])0+$/, '');
    const own = ownPatterns();
    const said = (own ? before.replace(own.createdAtEnd, '') : before).replace(
      AMBIGUOUS_PART_AT_END,
      '',
    );
    rest = `${said.replace(/[\s._-]+$/, '')} ${rest.slice(number.end).replace(/^[\s._-]+/, '')}`;
  }
  rest = withoutKindWords(withoutDateAndVersion(rest).replaceAll('_', ' ')).replace(/\s+/g, ' ');
  const folder = folderName.normalize('NFC').toLowerCase();
  const at = folder === '' ? -1 : rest.toLowerCase().indexOf(folder);
  if (at >= 0) rest = `${rest.slice(0, at)} ${rest.slice(at + folder.length)}`;
  return rest.replace(/\s+/g, ' ').replace(/^[\s.,:;–-]+|[\s.,:;–-]+$/g, '');
}
