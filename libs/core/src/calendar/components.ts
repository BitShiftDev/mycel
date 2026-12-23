import ICAL from 'ical.js';
import { t } from '@mycel/i18n';
import { registerSystemTimezones } from './system-timezone';

/** Alle `VCALENDAR` einer Datei; meist ist es einer. Wirft mit Klartext, wenn es keiner ist. */
export function readComponents(text: string): ICAL.Component[] {
  const source = text.replace(/^\uFEFF/, '').trim();
  if (!/^BEGIN:VCALENDAR\s*$/im.test(source)) throw new Error(t('calendarErrors.noCalendar'));
  registerSystemTimezones(source);
  let parsed: unknown[];
  try {
    parsed = ICAL.parse(source) as unknown[];
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(t('calendarErrors.damaged', { reason }), { cause: error });
  }
  // Bei mehreren Kalendern liefert der Parser eine Liste statt eines einzelnen.
  const roots = typeof parsed[0] === 'string' ? [parsed] : parsed;
  return roots
    .map((root) => new ICAL.Component(root as unknown[]))
    .filter((component) => component.name === 'vcalendar');
}

/** Kennung eines Termins; ohne `UID` stehen Beginn und Titel dafür. */
export function uidOf(event: ICAL.Component): string {
  const text = (name: string) => event.getFirstPropertyValue(name)?.toString() ?? '';
  return text('uid') || `${text('dtstart')} ${text('summary')}`;
}

/**
 * Vergleichbarer Inhalt, unabhängig von der Reihenfolge. `DTSTAMP`, `CREATED` und `LAST-MODIFIED`
 * setzen viele Anbieter bei jedem Abruf neu; über den Termin sagen sie nichts.
 */
export function comparableContent(components: readonly ICAL.Component[]): string {
  return components
    .map((component) =>
      component.toString().replace(/^(?:DTSTAMP|CREATED|LAST-MODIFIED)[^\r\n]*\r?\n/gm, ''),
    )
    .sort()
    .join('\n');
}
