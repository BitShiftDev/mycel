import { currentLanguage } from './texts';

/** Zahl mit den Trennzeichen der Sprache: `1.234,5` oder `1,234.5`. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(currentLanguage(), options).format(value);
}

/** Datum, Uhrzeit oder beides, je nach `options`. */
export function formatDate(value: Date | number, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(currentLanguage(), options).format(value);
}

/** Uhrzeit: `18:05` oder `6:05 PM`. */
export function formatTime(value: Date | number): string {
  return formatDate(value, { timeStyle: 'short' });
}

/** Zeitspanne an einem Tag: `18:05–19:00` oder `6:05–7:00 PM`. Die Tageshälfte steht nur einmal. */
export function formatTimeRange(from: Date | number, to: Date | number): string {
  const dayPeriod = (time: string) => /\s[AP]M$/.exec(time)?.[0] ?? '';
  const [start, end] = [formatTime(from), formatTime(to)];
  const shared = dayPeriod(start) === dayPeriod(end) ? dayPeriod(end).length : 0;
  return `${start.slice(0, start.length - shared)}–${end}`;
}

/** Zeitraum, der Gemeinsames nur einmal nennt: „21.–27. Dezember 2026“. */
export function formatDateRange(
  from: Date | number,
  to: Date | number,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(currentLanguage(), options).formatRange(from, to);
}

/** Abstand in Worten: „vor 2 Tagen“, „gestern“. Negative Werte liegen zurück. */
export function formatRelativeTime(value: number, unit: Intl.RelativeTimeFormatUnit): string {
  return new Intl.RelativeTimeFormat(currentLanguage(), { numeric: 'auto' }).format(value, unit);
}

/**
 * Vergleich zum Sortieren von Namen: ohne Groß- und Kleinschreibung und mit Zahlen nach ihrem Wert.
 * Einmal je Sortierung holen, nicht je Vergleich, denn das Anlegen kostet.
 */
export function textComparer(): (a: string, b: string) => number {
  return new Intl.Collator(currentLanguage(), { numeric: true, sensitivity: 'base' }).compare;
}
