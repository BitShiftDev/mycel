import { formatTime, formatTimeRange } from '@mycel/i18n';
import type { CalendarDate } from '@mycel/core/lessons';

/**
 * Der Raum ohne die Anschrift davor: „Haus A, Waldweg 3, 12345 Moosbach, A/1.02“ wird zu „A/1.02“.
 * Welches Haus es ist, weiß man; den Raum sucht man jedes Mal.
 */
export function shortPlace(location: string): string {
  const parts = location.split(/[,\n]/).map((part) => part.trim());
  const town = parts.findIndex((part) => /^\d{5}\s+\p{L}/u.test(part));
  const room =
    town < 0
      ? ''
      : parts
          .slice(town + 1)
          .filter(Boolean)
          .join(', ');
  return room || location;
}

/** „18:00–21:15“; leer an ganzen Tagen. */
export function timeText({ allDay, start, end }: CalendarDate): string {
  if (allDay) return '';
  return start === end ? formatTime(start) : formatTimeRange(start, end);
}

/** „18:00–21:15, A/1.02“; leer, wenn der Kalender weder Uhrzeit noch Raum nennt. */
export function whenAndWhere(date: CalendarDate | null): string {
  if (!date) return '';
  return [timeText(date), shortPlace(date.location)].filter(Boolean).join(', ');
}
