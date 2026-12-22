/** Ein Termin eines Fachs, wie er im Kalender steht. */
export interface CalendarDate {
  /** Der Tag als `JJJJ-MM-TT`. */
  readonly day: string;
  /** Beginn und Ende in Millisekunden. */
  readonly start: number;
  readonly end: number;
  readonly allDay: boolean;
  /** Raum oder „Webinar“; leer, wenn der Kalender keinen nennt. */
  readonly location: string;
}

/** Alles, was der Kalender über ein Fach sagt, jeweils der früheste Termin zuerst. */
export interface CalendarDates {
  readonly lessons: readonly CalendarDate[];
  readonly exams: readonly CalendarDate[];
  readonly submissions: readonly CalendarDate[];
  /**
   * Ob der Kalender schon länger vor der ersten Vorlesung beginnt. Viele Hochschulen liefern nur
   * das letzte halbe Jahr; dann ist die erste Vorlesung darin nicht die erste des Fachs.
   */
  readonly hasStart: boolean;
}

/** Eine Vorlesung aus dem Kalender, die nicht als Termin in der Tabelle steht. */
export interface LooseDate {
  readonly date: CalendarDate;
  /** Der Termin, zu dem sie gehört, obwohl „Termine“ einen anderen Tag nennt; sonst `null`. */
  readonly number: number | null;
}

/** Was der Kalender einem Ordner mit Terminen hinzufügt. */
export interface CalendarPlan {
  readonly loose: readonly LooseDate[];
  readonly exam: CalendarDate | null;
  readonly submissions: readonly CalendarDate[];
  /** Tage, die „In Termine übernehmen“ einträgt; leer, wenn die Notiz sie alle nennt. */
  readonly pending: PendingDates;
}

export interface PendingDates {
  readonly rows: readonly { readonly number: number; readonly date: string }[];
  readonly exam: string | null;
}

/** Ein Termin des Ordners, bevor der Kalender dazukommt. */
export interface KnownLesson {
  readonly number: number;
  readonly date: string | null;
  /** Ob der Tag in `Termine.md` steht statt in einem Dateinamen. */
  readonly isNoted: boolean;
}

export interface NumberedDates {
  /** Je Vorlesung im Kalender die Nummer des Termins; `null`, wenn sie offen ist. */
  readonly numbers: readonly (number | null)[];
  /** Nummern, die nur geraten wären. Sie gelten erst, wenn jemand sie übernimmt. */
  readonly guesses: readonly (number | null)[];
}

/**
 * Gibt den Vorlesungen aus dem Kalender die Nummern der Termine. Gemeinsame Tage sind die Anker,
 * von dort aus wird gezählt; passt die Anzahl dazwischen nicht, bleibt die Nummer offen. Eine
 * falsche Nummer brächte Mitschrift und Skript durcheinander, eine fehlende nicht.
 */
export function numberDates(
  dates: readonly CalendarDate[],
  known: readonly KnownLesson[],
  hasStart: boolean,
): NumberedDates {
  const numbers = dates.map((): number | null => null);
  const sorted = [...known].sort((a, b) => a.number - b.number);
  const used = new Set<number>();
  dates.forEach(({ day }, index) => {
    const same = sorted.find(({ number, date }) => date === day && !used.has(number));
    if (!same) return;
    numbers[index] = same.number;
    used.add(same.number);
  });

  const none = dates.map(() => null);
  const last = sorted.at(-1)?.number ?? 0;
  if (used.size === 0) {
    // Mehr Nummern als Vorlesungen: Die Dateien zählen etwas anderes, etwa Kapitel.
    if (last > dates.length) return { numbers, guesses: none };
    const counted = dates.map((_, index) => index + 1);
    // Tage, die nirgends im Kalender stehen, sprechen gegen ein Zählen von vorn.
    const agrees = hasStart && sorted.every(({ date }) => date === null);
    return agrees ? { numbers: counted, guesses: none } : { numbers, guesses: counted };
  }

  pairMoved(dates, numbers, sorted);
  countFromAnchors(numbers);
  pairMoved(dates, numbers, sorted);
  return { numbers, guesses: none };
}

function countFromAnchors(numbers: (number | null)[]): void {
  const anchors = numbers.flatMap((number, index) => (number === null ? [] : { index, number }));
  const isRising = anchors.every(
    ({ number }, index) => index === 0 || number > anchors[index - 1]!.number,
  );
  if (!isRising) return;
  const [first] = anchors;
  const last = anchors.at(-1);
  if (!first || !last) return;
  for (let index = 0; index < numbers.length; index++) {
    if (numbers[index] !== null) continue;
    if (index < first.index) {
      const number = first.number - (first.index - index);
      numbers[index] = number >= 1 ? number : null;
    } else if (index > last.index) {
      numbers[index] = last.number + (index - last.index);
    } else {
      const next = anchors.findIndex((anchor) => anchor.index > index);
      const [before, after] = [anchors[next - 1]!, anchors[next]!];
      const fits = after.number - before.number === after.index - before.index;
      numbers[index] = fits ? before.number + (index - before.index) : null;
    }
  }
}

/**
 * Eine verlegte Vorlesung steht im Kalender an einem anderen Tag als in der Notiz und bringt die
 * Zählung durcheinander. Fehlen auf beiden Seiten gleich viele, gehören sie der Reihe nach zusammen.
 */
function pairMoved(
  dates: readonly CalendarDate[],
  numbers: (number | null)[],
  known: readonly KnownLesson[],
): void {
  const firstDay = dates[0]?.day ?? '';
  const taken = new Set(numbers);
  const left = known.filter(
    ({ number, date, isNoted }) =>
      isNoted && date !== null && date >= firstDay && !taken.has(number),
  );
  const open = numbers.flatMap((number, index) => (number === null ? index : []));
  if (left.length !== open.length) return;
  open.forEach((index, at) => (numbers[index] = left[at]!.number));
}

/** Die nächste Prüfung, sonst die letzte. */
export function currentExam(exams: readonly CalendarDate[], today: string): CalendarDate | null {
  return exams.find(({ day }) => day >= today) ?? exams.at(-1) ?? null;
}
