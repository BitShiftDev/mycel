/** Stand einer Karte im Karteikasten. */
export interface CardProgress {
  /** Fach 1 bis 5; je höher, desto länger bis zur nächsten Wiederholung. */
  readonly box: number;
  /** Ab diesem Tag (`JJJJ-MM-TT`) ist die Karte wieder dran. */
  readonly due: string;
}

/** Stand je Karte, geordnet nach dem Text der Frage. */
export type StudyProgress = Readonly<Record<string, CardProgress>>;

/** Tage bis zur nächsten Wiederholung in Fach 1 bis 5. */
const INTERVAL_DAYS = [0, 1, 3, 7, 14] as const;
export const LAST_BOX = INTERVAL_DAYS.length;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Schlüssel einer Karte. Der Text der Frage, nicht Datei und Nummer: So behält eine Karte ihren
 * Stand, wenn man die Datei verschiebt oder Karten davor einfügt.
 */
export function cardKey(question: string): string {
  return question.replace(/\s+/g, ' ').trim();
}

/** Liest den gespeicherten Stand; was nicht stimmt, zählt als noch nicht abgefragt. */
export function progressFromJson(data: Readonly<Record<string, unknown>>): StudyProgress {
  return Object.fromEntries(
    Object.entries(data).flatMap(([key, value]) => {
      const { box, due } = (value ?? {}) as Partial<Record<keyof CardProgress, unknown>>;
      const isValid =
        typeof box === 'number' &&
        Number.isInteger(box) &&
        box >= 1 &&
        box <= LAST_BOX &&
        typeof due === 'string' &&
        DAY.test(due);
      return isValid ? [[key, { box, due }]] : [];
    }),
  );
}

export function progressOf(progress: StudyProgress, question: string): CardProgress | null {
  const key = cardKey(question);
  // Eine Frage „constructor“ träfe sonst die Eigenschaft jedes Objekts.
  return Object.hasOwn(progress, key) ? progress[key]! : null;
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Gewusst: ein Fach weiter. Nicht gewusst: zurück in Fach 1, heute noch einmal. */
export function answerCard(
  current: CardProgress | null,
  isKnown: boolean,
  today: string,
): CardProgress {
  const box = isKnown ? Math.min(LAST_BOX, (current?.box ?? 1) + 1) : 1;
  return { box, due: addDays(today, INTERVAL_DAYS[box - 1]!) };
}

/** Welche Karten eine Runde abfragt. */
export type QuizMode = 'due' | 'weak' | 'all';

/** `due`: fällige und neue; `weak`: Fach 1 und 2, auch wenn sie noch nicht fällig sind. */
export function isInQuiz(progress: CardProgress | null, mode: QuizMode, today: string): boolean {
  if (mode === 'all' || progress === null) return true;
  return mode === 'weak' ? progress.box <= 2 : progress.due <= today;
}

export interface DeckCounts {
  readonly total: number;
  /** Schon einmal abgefragt und wieder dran. */
  readonly due: number;
  readonly fresh: number;
  readonly weak: number;
  /** Im letzten Fach. */
  readonly known: number;
}

export function countCards(
  questions: Iterable<string>,
  progress: StudyProgress,
  today: string,
): DeckCounts {
  const counts = { total: 0, due: 0, fresh: 0, weak: 0, known: 0 };
  for (const question of questions) {
    const card = progressOf(progress, question);
    counts.total++;
    if (card === null) counts.fresh++;
    else if (card.due <= today) counts.due++;
    if (isInQuiz(card, 'weak', today)) counts.weak++;
    if (card?.box === LAST_BOX) counts.known++;
  }
  return counts;
}
