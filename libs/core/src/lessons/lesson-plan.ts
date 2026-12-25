import { textComparer } from '@mycel/i18n';
import {
  currentExam,
  numberDates,
  type CalendarDate,
  type CalendarDates,
  type CalendarPlan,
  type LooseDate,
} from './calendar-dates';
import type { LessonNote } from './lesson-note';
import { isHiddenKind, materialKinds, type ByKind, type MaterialKind } from './material-kinds';
import { isMaterialFolder, readMaterialName, topicOf, type MaterialFile } from './material-name';

/** Ein Termin mit seinen Unterlagen. */
export interface Lesson {
  readonly number: number;
  /** Leer, wenn weder `Termine.md` noch ein Dateiname eines nennt. */
  readonly topic: string;
  readonly date: string | null;
  /** Uhrzeit und Raum, wenn der Kalender an diesem Tag eine Vorlesung nennt. */
  readonly time: CalendarDate | null;
  /**
   * `past`: war schon, heute eingeschlossen; `future`: hat ein Datum, das noch kommt; `open`: ohne
   * Datum und ohne Anzeichen, dass er schon war.
   */
  readonly state: 'past' | 'future' | 'open';
  readonly today: boolean;
  /** Auch die in ausgeblendeten Spalten; sie stehen zusätzlich in {@link LessonPlan.others}. */
  readonly files: Readonly<ByKind<readonly MaterialFile[]>>;
}

/** Eine Datei in einem Ordner für Unterlagen, deren Termin nicht feststeht. */
export interface UnplacedFile {
  readonly file: MaterialFile;
  readonly kind: MaterialKind;
}

export interface LessonPlan {
  readonly lessons: readonly Lesson[];
  readonly unplaced: readonly UnplacedFile[];
  /** Was in keiner sichtbaren Spalte steht, etwa ein Modulhandbuch. */
  readonly others: readonly MaterialFile[];
  /** Pfade, deren Platz in `Termine.md` steht. */
  readonly assigned: ReadonlySet<string>;
  readonly exam: string | null;
  /** Sichtbare Arten, die der Ordner überhaupt nutzt; nur sie können fehlen. */
  readonly usedKinds: ReadonlySet<MaterialKind>;
  /** Wie viele Unterlagen zu vergangenen Terminen da sein sollten und wie viele fehlen. */
  readonly expected: number;
  readonly missing: number;
  /** `null`, wenn dem Ordner kein Fach aus dem Kalender zugeordnet ist. */
  readonly calendar: CalendarPlan | null;
}

export interface LessonPlanInput {
  readonly folderName: string;
  readonly files: readonly MaterialFile[];
  readonly note: LessonNote | null;
  /** Löst ein Linkziel aus `Termine.md` zum Pfad einer Datei auf. */
  readonly resolve: (link: string) => string | null;
  /** Heute als `JJJJ-MM-TT`. */
  readonly today: string;
  /** Was der Kalender über das Fach sagt; `Termine.md` und Dateinamen gehen vor. */
  readonly calendar?: CalendarDates | null;
}

/** So viele fehlende Nummern am Stück gelten als Lücke, mehr als eigene Zählung der Dateien. */
const MAX_NUMBER_GAP = 5;
/** Ab so vielen Skripten ist ein Wort, das in allen steht, ein Kürzel des Fachs. */
const MIN_SCRIPTS_FOR_COMMON_WORDS = 3;

interface Draft {
  date: string | null;
  time: CalendarDate | null;
  topic: string;
  readonly files: ByKind<MaterialFile[]>;
}

function emptyFiles(): ByKind<MaterialFile[]> {
  return { script: [], notes: [], summary: [], exercise: [] };
}

/**
 * Ordnet die Dateien eines Ordners seinen Terminen zu: Was in `Termine.md` steht, gilt; alles andere
 * sagen Ordner und Dateiname. Der Kalender ergänzt, was beide offen lassen. `null`, wenn der Ordner keine Termine hat und eine einfache
 * Dateiliste zeigt.
 */
export function buildLessonPlan(input: LessonPlanInput): LessonPlan | null {
  const { files, note, today, calendar = null } = input;
  const kinds = materialKinds();
  const byPath = new Map(files.map((file) => [file.path, file]));
  const drafts = new Map<number, Draft>();
  const draftOf = (number: number): Draft => {
    const known = drafts.get(number);
    if (known) return known;
    const created: Draft = { date: null, time: null, topic: '', files: emptyFiles() };
    drafts.set(number, created);
    return created;
  };

  const assigned = new Set<string>();
  const others: MaterialFile[] = [];
  const numbered = note?.rows.some((row) => row.number !== null) ?? false;
  for (const row of note?.rows ?? []) {
    const draft = row.number === null ? null : draftOf(row.number);
    if (draft) {
      draft.date ??= row.date;
      draft.topic ||= row.topic;
    }
    for (const kind of kinds) {
      for (const link of row.links[kind] ?? []) {
        const path = input.resolve(link);
        const file = path === null ? undefined : byPath.get(path);
        if (!file || assigned.has(file.path)) continue;
        assigned.add(file.path);
        (draft ? (draft.files[kind] ??= []) : others).push(file);
      }
    }
  }

  const undated: { file: MaterialFile; kind: MaterialKind; date: string | null }[] = [];
  const recognized = new Set<number>();
  const dates = new Map<number, Partial<Record<MaterialKind, string>>>();
  for (const file of files) {
    if (assigned.has(file.path)) continue;
    const { kind, number, date } = readMaterialName(file);
    if (kind === null) {
      // Nur was direkt im Ordner liegt; andere Unterordner stehen als Ordner da.
      if (file.folders.length === 0) others.push(file);
    } else if (number === null) {
      undated.push({ file, kind, date });
    } else {
      recognized.add(number);
      (draftOf(number).files[kind] ??= []).push(file);
      if (date) dates.set(number, { [kind]: date, ...dates.get(number) });
    }
  }
  // Der Ordner „Skripte“ selbst ist eine Dateiliste, auch wenn seine Dateien Nummern tragen.
  const recognizable = recognized.size >= 2 && !isMaterialFolder(input.folderName);
  if (!numbered && !recognizable && !calendar) return null;

  // Die Notiz entsteht am Tag des Termins, ein Skript oft vorher.
  for (const [number, found] of dates) {
    draftOf(number).date ??= found.notes ?? found.summary ?? found.script ?? found.exercise ?? null;
  }
  const planned = calendar && addCalendar(calendar, drafts, draftOf, note, today);
  const unplaced: UnplacedFile[] = [];
  for (const { file, kind, date } of undated) {
    const same = date === null ? [] : [...drafts.values()].filter((draft) => draft.date === date);
    if (same.length === 1) (same[0]!.files[kind] ??= []).push(file);
    else if (isHiddenKind(kind)) others.push(file);
    else unplaced.push({ file, kind });
  }
  for (const kind of kinds.filter(isHiddenKind)) {
    for (const draft of drafts.values()) others.push(...(draft.files[kind] ?? []));
  }
  fillGaps([...drafts.keys()], draftOf);
  addTopics(drafts, input.folderName);

  const compareFiles = fileComparer();
  const usedKinds = new Set(
    kinds.filter(
      (kind) =>
        !isHiddenKind(kind) && [...drafts.values()].some((draft) => draft.files[kind]?.length),
    ),
  );
  const reached = lastPastLesson(drafts, today);
  const lessons = [...drafts]
    .sort(([a], [b]) => a - b)
    .map(([number, { date, time, topic, files: material }]): Lesson => {
      for (const kind of kinds) material[kind]?.sort(compareFiles);
      const past = date === null ? number <= reached : date <= today;
      return {
        number,
        topic,
        date,
        time,
        state: past ? 'past' : date === null ? 'open' : 'future',
        today: date === today,
        files: material,
      };
    });
  const past = lessons.filter((lesson) => lesson.state === 'past');
  const missing = past.reduce(
    (sum, lesson) => sum + [...usedKinds].filter((kind) => !lesson.files[kind]?.length).length,
    0,
  );
  return {
    lessons,
    unplaced: unplaced.sort((a, b) => compareFiles(a.file, b.file)),
    others: others.sort(compareFiles),
    assigned,
    exam: note?.exam ?? planned?.exam?.day ?? null,
    usedKinds,
    expected: past.length * usedKinds.size,
    missing,
    calendar: planned,
  };
}

/** Trägt Tage, Uhrzeiten und Räume aus dem Kalender ein, ohne einen bekannten Tag zu ändern. */
function addCalendar(
  { lessons, exams, submissions, hasStart }: CalendarDates,
  drafts: ReadonlyMap<number, Draft>,
  draftOf: (number: number) => Draft,
  note: LessonNote | null,
  today: string,
): CalendarPlan {
  const noted = new Map((note?.rows ?? []).map(({ number, date }) => [number, date]));
  const known = [...drafts].map(([number, { date }]) => ({
    number,
    date,
    isNoted: (noted.get(number) ?? null) !== null,
  }));
  const { numbers, guesses } = numberDates(lessons, known, hasStart);
  const loose: LooseDate[] = [];
  const rows: { number: number; date: string }[] = [];
  lessons.forEach((date, index) => {
    const number = numbers[index] ?? null;
    const before = number === null ? null : (drafts.get(number)?.date ?? null);
    const isMoved = before !== null && before !== date.day;
    // Eine Mitschrift von einem anderen Tag belegt, dass dieser Termin damals war.
    const isTaken = isMoved && !known.some((lesson) => lesson.number === number && lesson.isNoted);
    if (number === null || isMoved) {
      loose.push({ date, number: isTaken ? null : number });
    } else {
      const draft = draftOf(number);
      draft.date = date.day;
      draft.time = date;
    }
    const row = isTaken ? null : (number ?? guesses[index] ?? null);
    if (row !== null && noted.get(row) !== date.day) rows.push({ number: row, date: date.day });
  });
  const current = currentExam(exams, today);
  return {
    loose,
    // Nennt die Notiz einen anderen Tag, gelten Uhrzeit und Raum aus dem Kalender dort nicht.
    exam: exams.find(({ day }) => day === note?.exam) ?? current,
    submissions,
    pending: { rows, exam: current && current.day !== note?.exam ? current.day : null },
  };
}

/** Vergleicht Dateien nach Name, dann Pfad. Einmal je Plan holen, denn das Anlegen kostet. */
function fileComparer(): (a: MaterialFile, b: MaterialFile) => number {
  const compare = textComparer();
  return (a, b) => compare(a.basename, b.basename) || compare(a.path, b.path);
}

/** Termine, zu denen noch gar nichts da ist, sollen auffallen. */
function fillGaps(numbers: readonly number[], add: (number: number) => unknown): void {
  let previous = 0;
  for (const number of [...numbers].sort((a, b) => a - b)) {
    if (number - previous - 1 <= MAX_NUMBER_GAP) {
      for (let missing = previous + 1; missing < number; missing++) add(missing);
    }
    previous = number;
  }
}

/**
 * Bis zu welcher Nummer Termine ohne Datum als vergangen gelten: Skripte gibt es oft für das ganze
 * Semester im Voraus, eigene Notizen und Übungen erst, wenn der Termin war.
 */
function lastPastLesson(drafts: ReadonlyMap<number, Draft>, today: string): number {
  let last = 0;
  for (const [number, { date, files }] of drafts) {
    const happened =
      date === null
        ? files.notes.length > 0 || files.summary.length > 0 || files.exercise.length > 0
        : date <= today;
    if (happened) last = Math.max(last, number);
  }
  return last;
}

/** Themen aus den Namen der Skripte, sonst der Mitschriften und Zusammenfassungen. */
function addTopics(drafts: ReadonlyMap<number, Draft>, folderName: string): void {
  const topics = (files: readonly MaterialFile[]) =>
    files.map((file) => topicOf(file.basename, folderName).split(' ').filter(Boolean));
  const scripts = [...drafts.values()].filter((draft) => draft.files.script.length > 0);
  const common = new Set<string>();
  if (scripts.length >= MIN_SCRIPTS_FOR_COMMON_WORDS) {
    const all = scripts.flatMap((draft) => topics(draft.files.script));
    for (const word of all[0] ?? []) {
      if (all.every((words) => words.includes(word))) common.add(word);
    }
  }
  for (const draft of drafts.values()) {
    if (draft.topic !== '') continue;
    for (const kind of ['script', 'notes', 'summary'] as const) {
      const [shortest] = topics(draft.files[kind])
        .map((words) => words.filter((word) => !common.has(word)).join(' '))
        .filter((topic) => topic !== '')
        .sort((a, b) => a.length - b.length);
      if (!shortest) continue;
      draft.topic = shortest;
      break;
    }
  }
}
