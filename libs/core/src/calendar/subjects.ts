import { currentProfile, type Profile } from '@mycel/i18n';
import { fold, isSameWord } from '../lessons/words';
import type { CalendarOccurrence } from './calendar';

/** Was ein Termin für das Fach ist, das er nennt. */
export type SubjectEventKind = 'lesson' | 'exam' | 'submission';

export interface SubjectEvent {
  /** Das Fach, wie der Titel es nennt, ohne Zusätze wie „Klausur“; leer, wenn nichts bleibt. */
  readonly subject: string;
  readonly kind: SubjectEventKind;
}

interface TitlePatterns {
  readonly atEnd: RegExp;
  readonly atStart: RegExp;
  readonly isSubmission: RegExp;
  readonly isLesson: RegExp;
  /** Steht das allein in einer Zeile der Beschreibung, ist es die Art des Termins. */
  readonly examLine: RegExp;
}

function titlePatterns(exam: string, lesson: string, connector: string): TitlePatterns {
  // check:texts Daten: Wörter in den Titeln von Terminen.
  const submission = String.raw`(?:schriftliche\s+)?abgabe(?:termin|frist)?|deadline|submission`;
  const kind = `${exam}|${submission}|${lesson}`;
  return {
    atEnd: new RegExp(String.raw`(?:^|[\s:–(-]+)(${kind})\)?\s*$`, 'iu'),
    atStart: new RegExp(String.raw`^(${kind})(?:\s+(?:${connector}))?[\s:–-]+`, 'iu'),
    isSubmission: new RegExp(String.raw`^(?:${submission})$`, 'iu'),
    isLesson: new RegExp(String.raw`^(?:${lesson})$`, 'iu'),
    examLine: new RegExp(String.raw`^(?:${exam})$`, 'iu'),
  };
}

// check:texts Daten: Wörter in den Titeln von Terminen.
const EXAM = String.raw`(?:nach|abschluss)?(?:klausur|prüfung)|(?:(?:final|midterm)\s+)?exam|midterm`;
const LESSON = String.raw`vorlesung|vl|lecture`;

const PATTERNS = {
  lessons: titlePatterns(EXAM, LESSON, 'in'),
  // check:texts Daten: Wörter in den Titeln von Terminen.
  meetings: titlePatterns(
    String.raw`${EXAM}|\p{L}*frist|meilenstein|milestone`,
    String.raw`${LESSON}|besprechung|meeting|jour\s+fixe|workshop`,
    'in|zum|zur|zu|for|on',
  ),
};

/** Liest aus Titel und Beschreibung, um welches Fach es geht und ob es eine Prüfung ist. Im Profil „Arbeit“ ist das Fach ein Projekt. */
export function readSubject(
  { title, description }: Pick<CalendarOccurrence, 'title' | 'description'>,
  profile: Profile = currentProfile(),
): SubjectEvent {
  const { atEnd, atStart, isLesson, isSubmission, examLine } =
    PATTERNS[profile.recognizesMeetings ? 'meetings' : 'lessons'];
  const text = title.normalize('NFC').trim();
  const end = atEnd.exec(text);
  const match = end ?? atStart.exec(text);
  const rest = end ? text.slice(0, end.index) : text.slice(match?.[0].length ?? 0);
  const subject = rest.trim();
  if (match && !isLesson.test(match[1]!)) {
    return { subject, kind: isSubmission.test(match[1]!) ? 'submission' : 'exam' };
  }
  const isExam = description
    .normalize('NFC')
    .split('\n')
    .some((line) => examLine.test(line.trim()));
  return { subject, kind: isExam ? 'exam' : 'lesson' };
}

/** Verbindet Wörter nur; „&“ im Kalender heißt im Ordner oft „und“. */
const CONNECTORS = new Set(['und', 'and', 'der', 'die', 'das', 'des', 'of', 'the']);

function wordsOf(name: string): string[] {
  return (fold(name).match(/\p{L}+|\d+/gu) ?? []).filter((word) => !CONNECTORS.has(word));
}

/** Gleich für „Pilzkunde & Moose“ und „Pilzkunde und Moose“. */
export function subjectKey(subject: string): string {
  return wordsOf(subject).join(' ');
}

/** So viele Wörter von Fach und Ordner müssen sich mindestens entsprechen. */
const MIN_MATCH = 0.6;
/** So viel besser als der zweite muss der beste Ordner sein, um vorgeschlagen zu werden. */
const MIN_LEAD = 0.15;

/** Wie gut ein Ordner zum Fach passt, von 0 bis 1. Verschiedene Nummern sind verschiedene Fächer. */
function similarity(subject: readonly string[], folder: readonly string[]): number {
  const isNumber = (word: string) => /^\d/.test(word);
  const numbers = (words: readonly string[]) => words.filter(isNumber).join(' ');
  if (numbers(subject) !== numbers(folder)) return 0;
  const left = [...folder];
  let same = 0;
  for (const word of subject) {
    const at = left.findIndex((other) => isSameWord(word, other));
    if (at === -1) continue;
    left.splice(at, 1);
    same++;
  }
  return same / Math.max(1, subject.length, folder.length);
}

export interface FolderMatch<T> {
  /** Ob überhaupt ein Ordner so ähnlich heißt. */
  readonly isKnown: boolean;
  /** Der passende Ordner; `null`, wenn keiner oder mehrere gleich gut passen. */
  readonly best: T | null;
}

/** Sucht zu einem Fach aus dem Kalender den Ordner, der so heißt. */
export function matchFolder<T extends { readonly name: string }>(
  subject: string,
  folders: readonly T[],
): FolderMatch<T> {
  const words = wordsOf(subject);
  const rated = folders
    .map((folder) => ({ folder, score: similarity(words, wordsOf(folder.name)) }))
    .filter(({ score }) => score >= MIN_MATCH)
    .sort((a, b) => b.score - a.score);
  const [best, second] = rated;
  const isClear = best && (!second || best.score - second.score >= MIN_LEAD);
  return { isKnown: rated.length > 0, best: isClear ? best.folder : null };
}
