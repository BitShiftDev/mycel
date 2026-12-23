import type { VaultFile } from '@mycel/core';
import type { AssignedKind, CalendarOccurrence, SubjectText } from '@mycel/core/calendar';
import { formatDate, formatTime, formatTimeRange, t, type TextKey } from '@mycel/i18n';
import { daysBetween, localDay, shortDay } from '../folder-page/folder-content';

/** So viele Farbrollen `--mycel-calendar-…` gibt es. */
const COLOR_COUNT = 8;

/** Woher ein Termin stammt, der in den Notizen eines Fachs steht statt in einem Kalender. */
export interface NoteDate {
  readonly kind: 'lesson' | 'exam';
  /** Pfad des Ordners, zu dem er gehört. */
  readonly folder: string;
  /** Pfad der Mitschrift, wenn es sie gibt. */
  readonly lessonNotes: string | null;
}

/** Das Fach, dem ein Termin aus einem Kalender zugeordnet ist. */
export interface EntrySubject extends Pick<NoteDate, 'folder' | 'lessonNotes'> {
  readonly kind: AssignedKind;
}

const KIND_TEXTS = {
  lesson: 'calendar.lecture',
  exam: 'calendar.exam',
  submission: 'calendar.submission',
  other: 'calendar.otherEvent',
} as const satisfies Record<AssignedKind, TextKey>;

export const KINDS = Object.keys(KIND_TEXTS) as readonly AssignedKind[];

/** So heißt die Art in der Oberfläche; das hängt am Profil des Vaults, steht also nicht fest. */
export const kindName = (kind: AssignedKind): string => t(KIND_TEXTS[kind]);

/** Ein Termin mit dem Kalender oder dem Fach, aus dem er stammt. */
export interface AgendaEntry {
  /** Eindeutig über alle Kalender. */
  readonly id: string;
  /** `null` bei einem Termin aus den Notizen. */
  readonly calendar: VaultFile | null;
  readonly note?: NoteDate;
  readonly subject?: EntrySubject;
  /** Aus einem Abo, dort ginge eine Änderung beim nächsten Abruf verloren, oder aus den Notizen. */
  readonly isReadOnly: boolean;
  readonly color: string;
  readonly occurrence: CalendarOccurrence;
}

/** Woran sich ablesen lässt, zu welchem Fach der Termin gehört. */
export function subjectText({ calendar, occurrence }: AgendaEntry): SubjectText {
  return { ...occurrence, calendar: calendar?.path ?? '' };
}

export interface AgendaDay {
  readonly day: string;
  readonly entries: readonly AgendaEntry[];
}

export interface AgendaMonth {
  /** „Dezember 2026“. */
  readonly title: string;
  readonly days: readonly AgendaDay[];
}

/**
 * Farbrolle je Kalender. Sie hängt am Pfad, damit ein Kalender seine behält, wenn andere
 * dazukommen; ist sie schon vergeben, nimmt er die nächste freie.
 */
export function calendarColors(files: readonly Pick<VaultFile, 'path'>[]): Map<string, string> {
  const colors = new Map<string, string>();
  const used = new Set<number>();
  for (const { path } of files) {
    let color = [...path].reduce((sum, char) => (sum * 31 + char.codePointAt(0)!) >>> 0, 7);
    color %= COLOR_COUNT;
    while (used.size < COLOR_COUNT && used.has(color)) color = (color + 1) % COLOR_COUNT;
    used.add(color);
    colors.set(path, `var(--mycel-calendar-${color + 1})`);
  }
  return colors;
}

/**
 * Ordnet Termine nach Monaten und Tagen. Ein Termin steht einmal da, an seinem ersten Tag; was
 * vor `firstDay` begonnen hat und noch läuft, steht an `firstDay`.
 */
export function agendaMonths(entries: readonly AgendaEntry[], firstDay: string): AgendaMonth[] {
  const days = new Map<string, AgendaEntry[]>();
  for (const entry of entries) {
    const { startDay } = entry.occurrence;
    const day = startDay < firstDay ? firstDay : startDay;
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  const months = new Map<string, AgendaDay[]>();
  for (const [day, all] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const month = day.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), { day, entries: all.sort(byTime) }]);
  }
  return [...months].map(([month, list]) => ({ title: monthName(`${month}-01`), days: list }));
}

/** Ganztägiges zuerst, danach nach Uhrzeit. */
export function byTime({ occurrence: a }: AgendaEntry, { occurrence: b }: AgendaEntry): number {
  return Number(b.allDay) - Number(a.allDay) || a.start - b.start || a.end - b.end;
}

/** „Dezember 2026“. */
export function monthName(day: string): string {
  return formatDate(new Date(day), { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** „Mi., 23. Dez.“, dazu „heute“ und „morgen“. */
export function dayTitle(
  day: string,
  today: string,
): { readonly date: string; readonly hint: string; readonly isToday: boolean } {
  const days = daysBetween(today, day);
  return {
    date: shortDay(day, day, { weekday: true }),
    hint: days === 0 ? t('days.today') : days === 1 ? t('days.tomorrow') : '',
    isToday: days === 0,
  };
}

/** Die Zeit in der Zeile eines Tages: „18:00–21:15“, „ganztägig“ oder „bis 26. Dez.“. */
export function timeText(occurrence: CalendarOccurrence, day: string): string {
  const { allDay, startDay, endDay, start, end } = occurrence;
  const untilDay = t('calendar.until', { end: shortDay(endDay, day) });
  if (allDay) return endDay > day ? untilDay : t('calendar.allDay');
  if (startDay < day)
    return endDay > day ? untilDay : t('calendar.until', { end: formatTime(end) });
  if (start === end) return formatTime(start);
  // Bis in die Nacht reicht die Uhrzeit, bei mehreren Tagen zählt der letzte.
  return daysBetween(startDay, endDay) > 1
    ? t('calendar.span', { start: formatTime(start), end: shortDay(endDay, day) })
    : formatTimeRange(start, end);
}

/** Was in der Zeile vor dem Titel steht. Notizen kennen nur den Tag, dann steht dort die Art. */
export function leadText({ note, occurrence }: AgendaEntry, day: string): string {
  if (note) return kindName(note.kind);
  return timeText(occurrence, day);
}

export function titleText({ occurrence }: AgendaEntry): string {
  return occurrence.title || t('calendar.untitled');
}

/** Die ganze Angabe in den Einzelheiten: „Mi., 23. Dez. 2026, 18:00–21:15“. */
export function fullTimeText(occurrence: CalendarOccurrence): string {
  const { allDay, startDay, endDay, start, end } = occurrence;
  // Ein anderer Bezugstag zeigt das Jahr immer.
  const date = (day: string) => shortDay(day, '', { weekday: true });
  if (allDay) {
    return startDay === endDay
      ? date(startDay)
      : t('calendar.span', { start: date(startDay), end: date(endDay) });
  }
  if (start === end) return `${date(startDay)}, ${formatTime(start)}`;
  return startDay === endDay
    ? `${date(startDay)}, ${formatTimeRange(start, end)}`
    : t('calendar.span', {
        start: `${date(startDay)}, ${formatTime(start)}`,
        end: `${date(endDay)}, ${formatTime(end)}`,
      });
}

/** Wann ein Abo zuletzt abgerufen wurde: „heute, 14:05“ oder „21. Dez., 09:30“. */
export function checkedText(time: number | null, today: string): string {
  if (time === null) return '';
  const day = localDay(new Date(time));
  return day === today
    ? t('calendar.checkedToday', { time: formatTime(time) })
    : `${shortDay(day, today)}, ${formatTime(time)}`;
}
