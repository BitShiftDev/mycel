import { formatDate, formatDateRange } from '@mycel/i18n';
import { daysBetween, localDay } from '../folder-page/folder-content';
import { byTime, type AgendaEntry } from './calendar-content';

const DAY_MINUTES = 24 * 60;
const DAY_MS = DAY_MINUTES * 60_000;
/** Kürzer zeichnet die Woche keinen Termin, sonst passt sein Titel nicht hinein. */
const MIN_BLOCK_MINUTES = 30;
/** Diese Stunden zeigt die Woche immer, frühere und spätere nur bei Bedarf. */
const USUAL_HOURS = { from: 8, to: 20 };

/** Ein Balken über einen oder mehrere Tage einer Woche. */
export interface Bar {
  readonly entry: AgendaEntry;
  /** Erster Tag des Balkens in der Woche, ab 0. */
  readonly column: number;
  readonly span: number;
  /** Zeile unter dem Tag, ab 0; Balken einer Zeile überdecken sich nicht. */
  readonly lane: number;
  /** Ob der Termin schon vor dieser Woche begann oder danach weitergeht. */
  readonly startsBefore: boolean;
  readonly endsAfter: boolean;
}

/** Ein Termin mit Uhrzeit in der Spalte seines Tages. */
export interface Block {
  readonly entry: AgendaEntry;
  /** Beginn und Ende in Minuten seit Mitternacht. */
  readonly from: number;
  readonly to: number;
  /** Platz unter gleichzeitigen Terminen, ab 0, und wie viele nebeneinander stehen. */
  readonly column: number;
  readonly columns: number;
}

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
}

/** Mitternacht zu Beginn eines Tages, in der Zeitzone des Nutzers. */
export function midnight(day: string): Date {
  return new Date(`${day}T00:00`);
}

/** Derselbe Tag einige Monate später oder früher; den 31. gibt es nicht überall. */
export function shiftMonths(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(year, month + months, 0).getDate();
  return localDay(new Date(year, month - 1 + months, Math.min(date, lastDay)));
}

/** Die sieben Tage der Woche, in der `day` liegt, ab Montag. */
export function weekDays(day: string): string[] {
  const monday = addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** Alle Wochen, die der Monat von `day` berührt. */
export function monthWeeks(day: string): string[][] {
  const month = day.slice(0, 7);
  const weeks: string[][] = [];
  let week = weekDays(`${month}-01`);
  do {
    weeks.push(week);
    week = weekDays(addDays(week[0]!, 7));
  } while (week[0]!.startsWith(month));
  return weeks;
}

/** Die Kalenderwoche nach ISO 8601: Sie gehört zu dem Jahr, in dem ihr Donnerstag liegt. */
export function weekNumber(day: string): number {
  const thursday = weekDays(day)[3]!;
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

/** Ob ein Termin ganze Tage belegt; einer bis in die Nacht zählt nur zu seinem ersten Tag. */
export function fillsDays({ occurrence: { allDay, start, end } }: AgendaEntry): boolean {
  return allDay || end - start >= DAY_MS;
}

/** Verteilt Termine auf die Zeilen einer Woche, lange zuerst, damit sie oben durchlaufen. */
export function placeBars(entries: readonly AgendaEntry[], days: readonly string[]): Bar[] {
  const first = days[0]!;
  const bars = entries.flatMap((entry) => {
    const { startDay, endDay } = entry.occurrence;
    const from = daysBetween(first, startDay);
    const to = fillsDays(entry) ? daysBetween(first, endDay) : from;
    if (to < 0 || from >= days.length) return [];
    const column = Math.max(from, 0);
    const span = Math.min(to, days.length - 1) - column + 1;
    return [{ entry, column, span, startsBefore: from < 0, endsAfter: to >= days.length }];
  });
  bars.sort((a, b) => a.column - b.column || b.span - a.span || byTime(a.entry, b.entry));
  /** Der erste freie Tag je Zeile. */
  const free: number[] = [];
  return bars.map((bar) => {
    const open = free.findIndex((column) => column <= bar.column);
    const lane = open === -1 ? free.length : open;
    free[lane] = bar.column + bar.span;
    return { ...bar, lane };
  });
}

/**
 * Kürzt eine Woche auf höchstens `lanes` Zeilen. Reicht der Platz nicht, bleibt die letzte für
 * „2 weitere“; `more` zählt je Tag, was dort fehlt.
 */
export function limitBars(
  bars: readonly Bar[],
  lanes: number,
): { readonly shown: Bar[]; readonly more: number[] } {
  const isFull = bars.some(({ lane }) => lane >= lanes);
  const limit = isFull ? lanes - 1 : lanes;
  const more = Array.from({ length: 7 }, () => 0);
  for (const { lane, column, span } of bars) {
    if (lane < limit) continue;
    for (let day = column; day < column + span; day++) more[day]!++;
  }
  return { shown: bars.filter(({ lane }) => lane < limit), more };
}

/** Termine mit Uhrzeit an einem Tag; gleichzeitige teilen sich die Breite. */
export function placeBlocks(entries: readonly AgendaEntry[], day: string): Block[] {
  const next = midnight(addDays(day, 1)).getTime();
  const spans = entries
    .filter((entry) => !fillsDays(entry))
    .flatMap((entry) => {
      const { startDay, endDay, start, end } = entry.occurrence;
      if (startDay > day || endDay < day) return [];
      const from = Math.min(startDay < day ? 0 : minuteOf(start), DAY_MINUTES - MIN_BLOCK_MINUTES);
      const to = end >= next ? DAY_MINUTES : minuteOf(end);
      return [{ entry, from, to: Math.max(to, from + MIN_BLOCK_MINUTES) }];
    })
    .sort((a, b) => a.from - b.from || b.to - a.to);

  const blocks: Block[] = [];
  /** Termine, die sich direkt oder über andere überschneiden; `ends` ist das Ende je Spalte. */
  let group: Omit<Block, 'columns'>[] = [];
  let ends: number[] = [];
  const finish = () => {
    blocks.push(...group.map((block) => ({ ...block, columns: ends.length })));
    [group, ends] = [[], []];
  };
  for (const span of spans) {
    if (ends.every((end) => end <= span.from)) finish();
    const open = ends.findIndex((end) => end <= span.from);
    const column = open === -1 ? ends.length : open;
    ends[column] = span.to;
    group.push({ ...span, column });
  }
  finish();
  return blocks;
}

/** Von welcher bis zu welcher Stunde die Woche reicht. */
export function hoursOf(blocks: readonly Block[]): { readonly from: number; readonly to: number } {
  return {
    from: Math.min(USUAL_HOURS.from, ...blocks.map(({ from }) => Math.floor(from / 60))),
    to: Math.max(USUAL_HOURS.to, ...blocks.map(({ to }) => Math.ceil(to / 60))),
  };
}

export function minuteOf(time: number | Date): number {
  const date = new Date(time);
  return date.getHours() * 60 + date.getMinutes();
}

/** „21.–27. Dezember 2026“, über einen Monats- oder Jahreswechsel hinweg mit beiden Monaten. */
export function weekName(day: string): string {
  const days = weekDays(day);
  return formatDateRange(new Date(days[0]!), new Date(days[6]!), {
    dateStyle: 'long',
    timeZone: 'UTC',
  });
}

/** „Mo“, „Di“ … */
export function weekdayName(day: string): string {
  return formatDate(new Date(day), { weekday: 'short', timeZone: 'UTC' });
}
