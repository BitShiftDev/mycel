import { formatDate, t } from '@mycel/i18n';
import type { LessonPlan } from './lesson-plan';
import { isHiddenKind, type MaterialKind } from './material-kinds';
import {
  isMaterialFolder,
  kindOfName,
  lessonNumberIn,
  namePattern,
  parseDay,
  readMaterialName,
  topicOf,
  withoutDateAndVersion,
  withoutKindWords,
  type MaterialFile,
} from './material-name';
import { isFolderFor, mostFrequent } from './new-note-name';
import { fold, isSameWord } from './words';

/** Ein Fach als möglicher Platz: ein Ordner mit Terminen oder mit Unterordnern wie „Skripte“. */
export interface FilingModule {
  readonly path: string;
  readonly name: string;
  readonly plan: LessonPlan | null;
  /** Alle Dateien darunter. */
  readonly files: readonly MaterialFile[];
  /** Alle Unterordner als Pfade relativ zum Fach, auch leere. */
  readonly subfolders: readonly string[];
}

/** Ein anderer Ordner als möglicher Platz. */
export interface FilingFolder {
  readonly path: string;
  readonly name: string;
  /** Dateien direkt darin. */
  readonly files: readonly { readonly basename: string; readonly extension: string }[];
}

export interface FilingPlaces {
  readonly modules: readonly FilingModule[];
  readonly folders: readonly FilingFolder[];
}

/** Wohin eine Datei gehört und woran Mycel das erkennt. */
export interface FilingSuggestion {
  /** Pfad des Ordners, in den die Datei soll. */
  readonly folder: string;
  /** Pfad des Fachs, zu dem sie gehört. */
  readonly module: string | null;
  readonly kind: MaterialKind | null;
  readonly number: number | null;
  /** Der Name sagt den Termin nicht; er muss in `Termine.md` stehen. */
  readonly needsEntry: boolean;
  /** Ganze Sätze, der wichtigste zuerst. */
  readonly reasons: readonly string[];
}

interface FileName {
  readonly basename: string;
  readonly extension: string;
}

/** Ab hier trägt ein Hinweis einen Vorschlag allein. */
const MIN_SCORE = 3;
/** So viel besser als der nächste Ort muss der beste sein; sonst wäre es geraten. */
const MIN_LEAD = 2;
/** In so vielen Skripten und in diesem Anteil davon steht ein Wort, das als Kürzel des Fachs gilt. */
const SHORTHAND = { files: 3, share: 1 / 3 };
/** Ab diesem Anteil sagt ein Wort oder eine Endung, in welchen Unterordner eine Datei gehört. */
const MIN_FOLDER_SHARE = 0.7;
/** So weit darf eine Nummer über den letzten bekannten Termin hinausgehen. */
const MAX_AHEAD = 3;
/** In einem Wiki-Link nicht unterzubringen, also auch nicht in `Termine.md`. */
const BREAKS_LINKS = /[#^[\]|]/;
/** Alte Fassungen; dort legt niemand Neues ab. */
const ARCHIVE = /archiv/i;
/** „Skript (1).pdf“ ist derselbe Download noch einmal. */
const DOWNLOAD_COUNTER = /\s*\(\d{1,3}\)$/;
// check:texts Daten: Wörter in Dateinamen.
const NO_CLUE = new Set(
  (
    'und oder der die das den dem des ein eine von vom fuer mit zum zur aus auf bei the and for ' +
    'with from neu alt final kopie copy scan datei dokument document download image img bild ' +
    'fom pdf version stand beispiel beispiele einfuehrung grundlagen daten system systeme ' +
    'uebungsaufgaben aufgaben aufgabe loesung loesungen ' +
    'example examples introduction basics exercise exercises solution solutions chapter unit part ' +
    'session lesson'
  ).split(' '),
);

/** Aussagekräftige Wörter eines Namens: gefaltet → so, wie sie dastehen. */
function wordsOf(name: string): Map<string, string> {
  const text = withoutKindWords(
    withoutDateAndVersion(name.normalize('NFC'))
      .replace(/(\p{Ll})(?=\p{Lu})/gu, '$1 ')
      .replace(/[^\p{L}\d]+/gu, ' '),
  );
  const words = new Map<string, string>();
  for (const word of text.match(/\p{L}{3,}/gu) ?? []) {
    const folded = fold(word);
    if (!NO_CLUE.has(folded)) words.set(folded, word);
  }
  return words;
}

/** Wie deutlich ein Name das Wort nennt: ganz (1) oder gekürzt wie „Mathe“ (½). */
function mention(words: ReadonlyMap<string, string>, wanted: string): number {
  if (words.has(wanted)) return 1;
  const isLoose = [...words.keys()].some(
    (word) =>
      Math.min(word.length, wanted.length) >= 5 &&
      (word.startsWith(wanted) || wanted.startsWith(word)),
  );
  return isLoose ? 0.5 : 0;
}

/** Der Name mit `#` statt Tagen und Zahlen; leer, wenn kaum Buchstaben bleiben. */
function skeletonOf({ basename, extension }: FileName): string {
  const skeleton = fold(basename)
    .replace(/\d+(?:[-_. ]*\d+)*/g, '#')
    .replace(/[\s._-]+/g, ' ')
    .trim();
  return skeleton.includes('#') && skeleton.replace(/[^\p{L}]/gu, '').length >= 4
    ? `${skeleton}.${extension}`
    : '';
}

/** Pfad in einem Ordner; der Stamm des Vaults ist `/`. */
function pathIn(folder: string, inside: string): string {
  return folder === '/' ? inside : `${folder}/${inside}`;
}

function fullName(file: FileName): string {
  return file.extension === '' ? file.basename : `${file.basename}.${file.extension}`;
}

interface PreparedModule {
  readonly module: FilingModule;
  readonly nameWords: readonly string[];
  readonly lessonNumbers: ReadonlySet<number>;
  readonly lastLesson: number;
  /** Wörter, die in vielen Skripten stehen, etwa „PIK“ für „Pilzkunde“. */
  readonly shorthands: ReadonlySet<string>;
  /** Wort → Termine, deren Thema es ist. */
  readonly topicWords: ReadonlyMap<string, ReadonlySet<number>>;
  readonly dates: ReadonlyMap<string, number>;
  readonly frameOf: (basename: string) => string | null;
  readonly named: readonly {
    readonly file: MaterialFile;
    readonly kind: MaterialKind;
    readonly pattern: string | null;
    readonly frame: string | null;
  }[];
}

/**
 * Wie ein Name gebaut ist, ohne sein Thema: „09_PIK_Sporen“ und „10_PIK_Hüte“ sind beide
 * „{n}_pik_*“. So heißen Skripte untereinander gleich und anders als Übungen.
 */
function frameOf(basename: string, fixed: (word: string) => boolean): string | null {
  const pattern = namePattern(basename)?.pattern;
  if (!pattern) return null;
  return pattern
    .replace(/(?<!\{)\p{L}+(?!\})/gu, (word) =>
      fixed(fold(word)) || withoutKindWords(word).trim() === '' ? fold(word) : '*',
    )
    .replace(/\*(?:[^\p{L}{*]+\*)+/gu, '*');
}

function prepareModule(module: FilingModule): PreparedModule {
  const { plan, files, name } = module;
  const nameWords = [...wordsOf(name).keys()];
  const scripts = files.filter((file) => readMaterialName(file).kind === 'script');
  const wordCounts = new Map<string, number>();
  for (const word of scripts.flatMap((file) => [...wordsOf(file.basename).keys()])) {
    wordCounts.set(word, (wordCounts.get(word) ?? 0) + 1);
  }
  const enough = Math.max(SHORTHAND.files, scripts.length * SHORTHAND.share);
  const topicWords = new Map<string, Set<number>>();
  const dates = new Map<string, number>();
  for (const { number, topic, date, files: material } of plan?.lessons ?? []) {
    if (date !== null) dates.set(date, number);
    const topics = Object.values(material)
      .flatMap((list = []) => list)
      .map((file) => topicOf(file.basename, name));
    for (const word of [topic, ...topics].flatMap((text) => [...wordsOf(text).keys()])) {
      if (nameWords.some((other) => isSameWord(other, word))) continue;
      const numbers = topicWords.get(word) ?? new Set<number>();
      topicWords.set(word, numbers.add(number));
    }
  }
  const numbers = (plan?.lessons ?? []).map(({ number }) => number);
  const shorthands = new Set(
    [...wordCounts].flatMap(([word, count]) => (count >= enough ? word : [])),
  );
  const isFixed = (word: string) => shorthands.has(word) || nameWords.includes(word);
  return {
    module,
    nameWords,
    lessonNumbers: new Set(numbers),
    lastLesson: Math.max(0, ...numbers),
    shorthands,
    frameOf: (basename) => frameOf(basename, isFixed),
    topicWords,
    dates,
    named: files.flatMap((file) => {
      const { kind } = readMaterialName(file);
      if (kind === null) return [];
      return [
        {
          file,
          kind,
          pattern: namePattern(file.basename)?.pattern ?? null,
          frame: frameOf(file.basename, isFixed),
        },
      ];
    }),
  };
}

interface Candidate {
  readonly score: number;
  readonly suggestion: FilingSuggestion;
}

/**
 * Bereitet die möglichen Plätze einmal auf und liefert eine Funktion, die je Datei den passenden
 * nennt. Sie urteilt nur nach Namen und Terminen. Passen mehrere Orte ähnlich gut oder keiner, gibt
 * es keinen Vorschlag: Ein falscher kostet mehr als keiner.
 */
export function prepareFiling(places: FilingPlaces): (file: FileName) => FilingSuggestion | null {
  const modules = places.modules.map(prepareModule);
  /** In wie vielen Fächern ein Wort vorkommt; nur eindeutige sagen etwas über das Fach. */
  const spread = new Map<string, number>();
  for (const { shorthands, topicWords } of modules) {
    for (const word of new Set([...shorthands, ...topicWords.keys()])) {
      spread.set(word, (spread.get(word) ?? 0) + 1);
    }
  }
  const habits = learnFolders(places.modules);
  // „Quellen“ oder „Klausur“ gibt es in vielen Fächern; dort zählt erst das Fach.
  const isInModule = (path: string) =>
    places.modules.some((module) => path.startsWith(pathIn(module.path, '')));
  const folders = places.folders
    .filter(({ path }) => !ARCHIVE.test(path))
    .map((folder) => {
      const skeletons = new Map<string, { count: number; readonly example: string }>();
      for (const file of folder.files) {
        const skeleton = skeletonOf(file);
        if (skeleton === '') continue;
        const known = skeletons.get(skeleton);
        if (known) known.count++;
        else skeletons.set(skeleton, { count: 1, example: fullName(file) });
      }
      return { folder, nameWords: [...wordsOf(folder.name).keys()], skeletons };
    });

  return ({ basename: original, extension: rawExtension }) => {
    const basename = original.normalize('NFC').replace(DOWNLOAD_COUNTER, '');
    const file: FileName = { basename, extension: rawExtension.toLowerCase() };
    const words = wordsOf(basename);
    const candidates: Candidate[] = [];
    for (const prepared of modules) {
      const candidate = rateModule(prepared, file, words, {
        spread,
        habits,
        filedAs: original,
      });
      if (candidate) candidates.push(candidate);
    }
    const skeleton = skeletonOf(file);
    for (const { folder, nameWords, skeletons } of folders) {
      const alike = skeletons.get(skeleton);
      const isNamed =
        nameWords.length > 0 &&
        !isInModule(folder.path) &&
        nameWords.every((name) => [...words.keys()].some((word) => isSameWord(word, name)));
      const score = (alike ? (alike.count > 1 ? 5 : 3) : 0) + (isNamed ? 3 : 0);
      if (score === 0) continue;
      candidates.push({
        score,
        suggestion: {
          folder: folder.path,
          module: null,
          kind: null,
          number: null,
          needsEntry: false,
          reasons: [
            alike
              ? t('lessons.namedLike', { name: alike.example })
              : t('lessons.nameFits', { name: folder.name }),
          ],
        },
      });
    }
    candidates.sort((a, b) => b.score - a.score);
    const [best, ...rest] = candidates;
    if (!best || best.score < MIN_SCORE) return null;
    const rival = rest.find(({ suggestion }) => suggestion.folder !== best.suggestion.folder);
    return rival && best.score - rival.score < MIN_LEAD ? null : best.suggestion;
  };
}

/** Was über alle Fächer hinweg gilt. */
interface Shared {
  readonly spread: ReadonlyMap<string, number>;
  readonly habits: ReadonlyMap<string, string>;
  /** Der Name mit allem, was zum Vergleichen weggelassen wurde; so liegt die Datei am Ende da. */
  readonly filedAs: string;
}

/**
 * Lernt aus allen Fächern, wohin ein Wort im Namen führt: Liegen die Lernzettel sonst in „Klausur“,
 * gehört der nächste auch dorthin. Ordner für Unterlagen zu Terminen zählen nicht, die sagt die Art.
 */
function learnFolders(modules: readonly FilingModule[]): Map<string, string> {
  const places = new Map<string, string[]>();
  for (const { files } of modules) {
    for (const { basename, folders } of files) {
      if (folders.length === 0 || folders.some((name) => ARCHIVE.test(name))) continue;
      for (const word of wordsOf(basename).keys()) {
        const known = places.get(word);
        if (known) known.push(folders.join('/'));
        else places.set(word, [folders.join('/')]);
      }
    }
  }
  const habits = new Map<string, string>();
  for (const [word, folders] of places) {
    const most = mostFrequent(folders, (folder) => folder);
    if (!most || isMaterialFolder(most.split('/')[0]!)) continue;
    const count = folders.filter((folder) => folder === most).length;
    if (count > 1 && count / folders.length >= MIN_FOLDER_SHARE) habits.set(word, most);
  }
  return habits;
}

function rateModule(
  prepared: PreparedModule,
  file: FileName,
  words: ReadonlyMap<string, string>,
  { spread, habits, filedAs }: Shared,
): Candidate | null {
  const { module, nameWords, shorthands, topicWords, dates, named } = prepared;
  const reasons: string[] = [];
  let score = 0;

  const share =
    nameWords.reduce((sum, word) => sum + mention(words, word), 0) / Math.max(1, nameWords.length);
  if (share >= 0.5) {
    score += 3 + 3 * share;
    reasons.push(t('lessons.nameFits', { name: module.name }));
  } else {
    const shorthand = [...words].find(([word]) => shorthands.has(word) && spread.get(word) === 1);
    if (shorthand) {
      score += 5;
      reasons.push(t('lessons.wordInNames', { word: shorthand[1] }));
    }
  }

  const pattern = namePattern(file.basename)?.pattern ?? null;
  const alike = pattern === null ? [] : named.filter((other) => other.pattern === pattern);
  const example = alike.find((other) => other.file.extension === file.extension);
  if (example) {
    score += alike.length > 1 ? 3 : 2;
    if (reasons.length === 0)
      reasons.push(t('lessons.namedLike', { name: fullName(example.file) }));
  }

  const said = lessonNumberIn(file.basename);
  const inReach =
    said !== null && (prepared.lessonNumbers.has(said) || said <= prepared.lastLesson + MAX_AHEAD);
  let number = inReach ? said : null;

  const topic = findTopic(words, topicWords, spread);
  // Ein Wort unter vielen trägt den Vorschlag nicht: „Funktionen“ in „Trigger und Funktionen in SQL“.
  if (topic && (score > 0 || topic.count * 2 >= words.size)) {
    const agrees = number !== null && topic.numbers.has(number);
    score += (topic.count > 1 ? 4 : 3) + (agrees ? 2 : 0);
    const [only] = topic.numbers;
    if (said === null && topic.numbers.size === 1) number = only!;
    if (number !== null && topic.numbers.has(number)) {
      reasons.push(t('lessons.topicOfSession', { word: topic.word, number }));
    } else if (reasons.length === 0) {
      reasons.push(t('lessons.topicKnown', { word: topic.word }));
    }
  }

  const day = parseDay(file.basename);
  const onDay = day === null ? undefined : dates.get(day);
  if (day !== null && onDay !== undefined && (said === null || said === onDay)) {
    // Was für eine Datei es ist, muss der Name dazusagen: Ein Scan vom selben Tag kann alles sein.
    score += kindOfName(file.basename, file.extension) === null ? 2 : 3;
    number ??= onDay;
    if (number === onDay) {
      const date = formatDate(new Date(day), { dateStyle: 'medium', timeZone: 'UTC' });
      reasons.push(t('lessons.dayOfSession', { day: date, number: onDay }));
    }
  }
  if (score === 0) return null;

  const sameType = named.filter((other) => other.file.extension === file.extension);
  const alikeHere = sameType.filter((other) => alike.includes(other));
  const frame = prepared.frameOf(file.basename);
  const framed = sameType.filter((other) => frame !== null && other.frame === frame);
  const special = alikeHere.length > 0 ? null : specialFolder(module, file, words, habits);
  const kind =
    special === null
      ? (usualKind(alikeHere) ??
        kindOfName(file.basename, file.extension) ??
        usualKind(framed) ??
        kindByExtension(prepared, file.extension, number !== null))
      : null;
  const inside = special ?? (kind === null ? '' : folderForKind(prepared, kind, file.extension));
  const { needsEntry, ...lesson } = lessonFor(
    prepared,
    { ...file, basename: filedAs },
    inside,
    kind,
    number,
  );
  const breaksLinks = BREAKS_LINKS.test(filedAs);
  const place = needsEntry && breaksLinks ? { number: null } : lesson;
  return {
    score,
    suggestion: {
      folder: inside === '' ? module.path : pathIn(module.path, inside),
      module: module.path,
      kind,
      number: place.number,
      needsEntry: needsEntry && !breaksLinks,
      reasons: reasons.slice(0, 2),
    },
  };
}

/** Wörter aus Themen, die es nur in diesem Fach gibt, und die Termine, auf die alle passen. */
function findTopic(
  words: ReadonlyMap<string, string>,
  topicWords: ReadonlyMap<string, ReadonlySet<number>>,
  spread: ReadonlyMap<string, number>,
): { readonly word: string; readonly count: number; readonly numbers: ReadonlySet<number> } | null {
  let found: { word: string; count: number; numbers: ReadonlySet<number> } | null = null;
  for (const [folded, word] of words) {
    if (folded.length < 4) continue;
    const numbers = new Set<number>();
    for (const [topic, lessons] of topicWords) {
      if (spread.get(topic) !== 1 || !isSameWord(topic, folded)) continue;
      for (const lesson of lessons) numbers.add(lesson);
    }
    if (numbers.size === 0) continue;
    if (!found) {
      found = { word, count: 1, numbers };
      continue;
    }
    const both: Set<number> = new Set([...found.numbers].filter((number) => numbers.has(number)));
    found = {
      word: numbers.size < found.numbers.size ? word : found.word,
      count: found.count + 1,
      numbers: both.size > 0 ? both : new Set([...found.numbers, ...numbers]),
    };
  }
  return found;
}

/** „Klausuren“ passt auch zu „Probeklausur“; kurze Namen träfen zu viel. */
function singular(name: string): string {
  const stem = name.replace(/(?:en|e|n|s)$/, '');
  return stem.length >= 5 ? stem : `\0${name}`;
}

/** Ein Unterordner, der nicht für Termine da ist, etwa „Klausur“ für „Probeklausur 2“. */
function specialFolder(
  { subfolders }: FilingModule,
  file: FileName,
  words: ReadonlyMap<string, string>,
  habits: ReadonlyMap<string, string>,
): string | null {
  for (const word of words.keys()) {
    const habit = habits.get(word);
    if (habit !== undefined && subfolders.includes(habit)) return habit;
  }
  const folded = fold(file.basename);
  return (
    subfolders.find(
      (name) =>
        !name.includes('/') &&
        !isMaterialFolder(name) &&
        !ARCHIVE.test(name) &&
        folded.includes(singular(fold(name))),
    ) ?? null
  );
}

/** Die häufigste Art; steht es gleich, ist es eher ein Skript. */
function usualKind(files: readonly { readonly kind: MaterialKind }[]): MaterialKind | null {
  const scriptsLast = [
    ...files.filter(({ kind }) => kind !== 'script'),
    ...files.filter(({ kind }) => kind === 'script'),
  ];
  return mostFrequent(scriptsLast, ({ kind }) => kind)?.kind ?? null;
}

/** Wozu Dateien dieser Endung im Fach sonst gehören; ohne Termin nur, wenn es fast immer so ist. */
function kindByExtension(
  { module, named }: PreparedModule,
  extension: string,
  hasLesson: boolean,
): MaterialKind | null {
  const same = named.filter(({ file }) => file.extension === extension);
  const most = usualKind(same);
  // check:texts Daten: ein Dateiname, wie ihn Vorlesungen haben.
  if (hasLesson) return most ?? kindOfName('Vorlesung', extension);
  const all = module.files.filter((file) => file.extension === extension).length;
  const count = same.filter(({ kind }) => kind === most).length;
  return count > 1 && count / all >= MIN_FOLDER_SHARE ? most : null;
}

function folderForKind(
  { module, named }: PreparedModule,
  kind: MaterialKind,
  extension: string,
): string {
  const same = named.filter(
    (other) => other.kind === kind && !other.file.folders.some((name) => ARCHIVE.test(name)),
  );
  const alike = same.filter(({ file }) => file.extension === extension);
  const sibling = mostFrequent(alike.length > 0 ? alike : same, ({ file }) =>
    file.folders.join('/'),
  );
  return (
    sibling?.file.folders.join('/') ??
    module.subfolders.find((name) => !name.includes('/') && isFolderFor(name, kind, extension)) ??
    ''
  );
}

/** Was die Ordnerseite nach dem Ablegen am Namen erkennt, und ob `Termine.md` nachhelfen muss. */
function lessonFor(
  { dates }: PreparedModule,
  file: FileName,
  inside: string,
  kind: MaterialKind | null,
  number: number | null,
): { readonly number: number | null; readonly needsEntry: boolean } {
  // In eine ausgeblendete Spalte trägt Mycel nichts ein; der Ordner dafür stimmt trotzdem.
  if (kind === null || number === null || isHiddenKind(kind)) {
    return { number: null, needsEntry: false };
  }
  const folders = inside === '' ? [] : inside.split('/');
  const read = readMaterialName({ ...file, path: '', folders });
  const onDay = read.date === null ? undefined : dates.get(read.date);
  const known = read.kind === kind && (read.number ?? onDay) === number;
  return { number, needsEntry: !known };
}
