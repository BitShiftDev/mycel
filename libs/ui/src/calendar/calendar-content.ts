import type { VaultFile } from '@mycel/core';
import type { CalendarOccurrence } from '@mycel/core/calendar';
import { daysBetween, localDay, shortDay } from '../folder-page/folder-content';

/** So viele Farbrollen `--mycel-calendar-…` gibt es. */
const COLOR_COUNT = 8;

/** Ein Termin mit dem Kalender, aus dem er stammt. */
export interface AgendaEntry {
  /** Eindeutig über alle Kalender. */
  readonly id: string;
  readonly calendar: VaultFile;
  /** Aus einem Abo; dort ginge eine Änderung beim nächsten Abruf verloren. */
  readonly isReadOnly: boolean;
  readonly color: string;
  readonly occurrence: CalendarOccurrence;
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
    // Ganztägiges zuerst, danach nach Uhrzeit.
    const sorted = all.sort(
      ({ occurrence: a }, { occurrence: b }) =>
        Number(b.allDay) - Number(a.allDay) || a.start - b.start || a.end - b.end,
    );
    months.set(month, [...(months.get(month) ?? []), { day, entries: sorted }]);
  }
  return [...months].map(([month, list]) => ({ title: monthTitle(month), days: list }));
}

function monthTitle(month: string): string {
  return new Intl.DateTimeFormat('de', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01`),
  );
}

/** „Mi., 23. Dez.“, dazu „heute“ und „morgen“. */
export function dayTitle(
  day: string,
  today: string,
): { readonly date: string; readonly hint: string } {
  const days = daysBetween(today, day);
  return {
    date: shortDay(day, day, { weekday: true }),
    hint: days === 0 ? 'Heute' : days === 1 ? 'Morgen' : '',
  };
}

function clock(time: number): string {
  return new Date(time).toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' });
}

/** Die Zeit in der Zeile eines Tages: „18:00–21:15“, „ganztägig“ oder „bis 26. Dez.“. */
export function timeText(occurrence: CalendarOccurrence, day: string): string {
  const { allDay, startDay, endDay, start, end } = occurrence;
  if (allDay) return endDay > day ? `bis ${shortDay(endDay, day)}` : 'ganztägig';
  if (startDay < day) return endDay > day ? `bis ${shortDay(endDay, day)}` : `bis ${clock(end)}`;
  if (start === end) return clock(start);
  // Bis in die Nacht reicht die Uhrzeit, bei mehreren Tagen zählt der letzte.
  return daysBetween(startDay, endDay) > 1
    ? `${clock(start)} bis ${shortDay(endDay, day)}`
    : `${clock(start)}–${clock(end)}`;
}

/** Die ganze Angabe in den Einzelheiten: „Mi., 23. Dez. 2026, 18:00–21:15“. */
export function fullTimeText(occurrence: CalendarOccurrence): string {
  const { allDay, startDay, endDay, start, end } = occurrence;
  // Ein anderer Bezugstag zeigt das Jahr immer.
  const date = (day: string) => shortDay(day, '', { weekday: true });
  if (allDay) return startDay === endDay ? date(startDay) : `${date(startDay)} bis ${date(endDay)}`;
  if (start === end) return `${date(startDay)}, ${clock(start)}`;
  return startDay === endDay
    ? `${date(startDay)}, ${clock(start)}–${clock(end)}`
    : `${date(startDay)}, ${clock(start)} bis ${date(endDay)}, ${clock(end)}`;
}

/** Wann ein Abo zuletzt abgerufen wurde: „heute, 14:05“ oder „21. Dez., 09:30“. */
export function checkedText(time: number | null, today: string): string {
  if (time === null) return '';
  const day = localDay(new Date(time));
  return `${day === today ? 'heute' : shortDay(day, today)}, ${clock(time)}`;
}
