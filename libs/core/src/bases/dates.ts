/**
 * Datum und Dauer in Bases (Bauplan 5, P5): Schreibweisen und Rechenregeln aus der öffentlichen
 * Hilfe. Rein, ohne Moment; formatiert wird über die Umgebung der Abfrage.
 */

const DAY_MS = 86_400_000;
/** Mittlere Monatslänge, nur um eine Dauer mit Monaten in Tage umzurechnen. */
const AVERAGE_MONTH_MS = 30.436875 * DAY_MS;

/** Ein Zeitpunkt in Ortszeit; `hasTime` unterscheidet ein Datum von Datum mit Uhrzeit. */
export class BasesDate {
  constructor(
    /** Millisekunden seit Epoche. */
    readonly time: number,
    readonly hasTime: boolean,
  ) {}

  toDate(): Date {
    return new Date(this.time);
  }

  /** Derselbe Tag um Mitternacht, ohne Uhrzeit. */
  dayOnly(): BasesDate {
    const date = this.toDate();
    date.setHours(0, 0, 0, 0);
    return new BasesDate(date.getTime(), false);
  }
}

/** Eine Zeitspanne; Monate und Jahre zählen im Kalender, alles andere in Millisekunden. */
export class BasesDuration {
  constructor(
    readonly months: number,
    readonly milliseconds: number,
  ) {}

  /** Ungefähre Länge in Millisekunden, zum Vergleichen und Umrechnen. */
  get total(): number {
    return this.months * AVERAGE_MONTH_MS + this.milliseconds;
  }

  negate(): BasesDuration {
    return new BasesDuration(-this.months, -this.milliseconds);
  }

  plus(other: BasesDuration): BasesDuration {
    return new BasesDuration(this.months + other.months, this.milliseconds + other.milliseconds);
  }

  times(factor: number): BasesDuration {
    return new BasesDuration(this.months * factor, this.milliseconds * factor);
  }
}

const DATE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/;

/** Liest `YYYY-MM-DD`, wahlweise mit Uhrzeit und Zeitzone; ohne Zone gilt die Ortszeit. */
export function parseBasesDate(text: string): BasesDate | null {
  const match = DATE.exec(text.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute, second, fraction, zone] = match;
  const parts = [
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour ?? 0),
    Number(minute ?? 0),
    Number(second ?? 0),
    Number((fraction ?? '').padEnd(3, '0')),
  ] as const;
  const date = new Date(2000, 0, 1);
  date.setFullYear(parts[0], parts[1], parts[2]);
  date.setHours(parts[3], parts[4], parts[5], parts[6]);
  // `2026-02-30` gibt es nicht; `Date` würde daraus still den März machen.
  if (date.getMonth() !== parts[1] || date.getDate() !== parts[2]) return null;
  if (parts[3] > 23 || parts[4] > 59 || parts[5] > 59) return null;
  const hasTime = hour !== undefined;
  if (!zone) return new BasesDate(date.getTime(), hasTime);
  const offset =
    zone === 'Z'
      ? 0
      : (zone.startsWith('-') ? -1 : 1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(-2)));
  const utc = new Date(0);
  utc.setUTCFullYear(parts[0], parts[1], parts[2]);
  utc.setUTCHours(parts[3], parts[4], parts[5], parts[6]);
  return new BasesDate(utc.getTime() - offset * 60_000, hasTime);
}

/** Längste Schreibweise zuerst; `M` (Monat) und `m` (Minute) unterscheiden sich nur im Fall. */
const WORD_UNITS: Readonly<Record<string, readonly [months: number, milliseconds: number]>> = {
  year: [12, 0],
  month: [1, 0],
  week: [0, 7 * DAY_MS],
  day: [0, DAY_MS],
  hour: [0, 3_600_000],
  minute: [0, 60_000],
  second: [0, 1000],
};
const LETTER_UNITS: Readonly<Record<string, string>> = {
  y: 'year',
  M: 'month',
  w: 'week',
  d: 'day',
  h: 'hour',
  m: 'minute',
  s: 'second',
};

const DURATION_PART = /\s*([+-]?\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s*,?/y;

/** Liest Dauern wie `1d`, `2 weeks`, `-3M` oder `1h 30m`; `null`, wenn der Text keine ist. */
export function parseBasesDuration(text: string): BasesDuration | null {
  const source = text.trim();
  if (source === '') return null;
  let months = 0;
  let milliseconds = 0;
  DURATION_PART.lastIndex = 0;
  while (DURATION_PART.lastIndex < source.length) {
    const match = DURATION_PART.exec(source);
    if (!match) return null;
    const name = match[2]!;
    const word = name.length === 1 ? LETTER_UNITS[name] : name.toLowerCase().replace(/s$/, '');
    if (!word || !Object.hasOwn(WORD_UNITS, word)) return null;
    const unit = WORD_UNITS[word]!;
    const amount = Number(match[1]);
    months += amount * unit[0];
    milliseconds += amount * unit[1];
  }
  return new BasesDuration(months, milliseconds);
}

/** Letzter Tag des Monats, damit „31. Januar plus ein Monat“ Ende Februar ergibt. */
function addMonths(date: Date, months: number): void {
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, last));
}

export function addDuration(start: BasesDate, duration: BasesDuration): BasesDate {
  const date = start.toDate();
  const months = Math.trunc(duration.months);
  if (months !== 0) addMonths(date, months);
  const rest = duration.milliseconds + (duration.months - months) * AVERAGE_MONTH_MS;
  // Ganze Tage auf ein Datum ohne Uhrzeit zählen im Kalender, auch über die Zeitumstellung.
  if (!start.hasTime && rest % DAY_MS === 0) {
    date.setDate(date.getDate() + rest / DAY_MS);
    return new BasesDate(date.getTime(), false);
  }
  return new BasesDate(date.getTime() + rest, start.hasTime || rest !== 0);
}

/** `a - b`; zwischen zwei Daten ohne Uhrzeit zählen ganze Kalendertage. */
export function dateDifference(a: BasesDate, b: BasesDate): BasesDuration {
  if (a.hasTime || b.hasTime) return new BasesDuration(0, a.time - b.time);
  const utcDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return new BasesDuration(0, utcDay(a.toDate()) - utcDay(b.toDate()));
}

const DURATION_FIELDS: Readonly<Record<string, number>> = {
  years: 12 * AVERAGE_MONTH_MS,
  months: AVERAGE_MONTH_MS,
  weeks: 7 * DAY_MS,
  days: DAY_MS,
  hours: 3_600_000,
  minutes: 60_000,
  seconds: 1000,
  milliseconds: 1,
};

/** Die ganze Dauer in einer Einheit, etwa `(a - b).days`; `null` für unbekannte Felder. */
export function durationField(duration: BasesDuration, name: string): number | null {
  return Object.hasOwn(DURATION_FIELDS, name) ? duration.total / DURATION_FIELDS[name]! : null;
}

const SPOKEN_UNITS: readonly (readonly [number, string, string])[] = [
  [365 * DAY_MS, 'Jahr', 'Jahre'],
  [AVERAGE_MONTH_MS, 'Monat', 'Monate'],
  [DAY_MS, 'Tag', 'Tage'],
  [3_600_000, 'Stunde', 'Stunden'],
  [60_000, 'Minute', 'Minuten'],
  [1000, 'Sekunde', 'Sekunden'],
];

/** Lesbare Dauer mit höchstens zwei Einheiten, etwa „3 Tage 4 Stunden“. */
export function describeDuration(duration: BasesDuration): string {
  let rest = Math.abs(duration.total);
  const parts: string[] = [];
  for (const [size, one, many] of SPOKEN_UNITS) {
    const count = Math.floor(rest / size);
    if (count === 0) {
      if (parts.length > 0) break;
      continue;
    }
    parts.push(`${count} ${count === 1 ? one : many}`);
    rest -= count * size;
    if (parts.length === 2) break;
  }
  const text = parts.join(' ') || '0 Sekunden';
  return duration.total < 0 && parts.length > 0 ? `-${text}` : text;
}

const RELATIVE_UNITS: readonly (readonly [number, Intl.RelativeTimeFormatUnit])[] = [
  [365 * DAY_MS, 'year'],
  [AVERAGE_MONTH_MS, 'month'],
  [DAY_MS, 'day'],
  [3_600_000, 'hour'],
  [60_000, 'minute'],
  [1000, 'second'],
];

/** „vor 3 Tagen“, „in 2 Stunden“. Ein Datum ohne Uhrzeit zählt in Tagen: „heute“, „morgen“. */
export function relativeDate(date: BasesDate, now: Date): string {
  const format = new Intl.RelativeTimeFormat('de', { numeric: 'auto' });
  const today = new BasesDate(now.getTime(), true).dayOnly();
  let difference = date.hasTime
    ? date.time - now.getTime()
    : dateDifference(date, today).milliseconds;
  if (!date.hasTime && Math.abs(difference) < AVERAGE_MONTH_MS) {
    return format.format(Math.round(difference / DAY_MS), 'day');
  }
  const [size, unit] =
    RELATIVE_UNITS.find(([size]) => Math.abs(difference) >= size) ?? RELATIVE_UNITS.at(-1)!;
  difference /= size;
  return format.format(Math.trunc(difference), unit);
}
