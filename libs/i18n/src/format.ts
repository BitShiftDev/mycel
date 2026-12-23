import { currentLanguage } from './texts';

/** Zahl mit den Trennzeichen der Sprache: `1.234,5` oder `1,234.5`. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(currentLanguage(), options).format(value);
}

/** Datum, Uhrzeit oder beides, je nach `options`. */
export function formatDate(value: Date | number, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(currentLanguage(), options).format(value);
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
