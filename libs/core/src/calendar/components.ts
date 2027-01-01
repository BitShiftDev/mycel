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

/** Angaben, die viele Anbieter bei jedem Abruf neu setzen; über den Termin sagen sie nichts. */
const VOLATILE_PROPERTIES = new Set(['dtstamp', 'created', 'last-modified', 'uid']);

/**
 * Vergleichbarer Inhalt, unabhängig von der Reihenfolge und von {@link VOLATILE_PROPERTIES}. Die
 * Kennung selbst zählt nicht, wohl aber, welche Einträge sie verbindet: Ein verlegter Tag gehört
 * weiter zu seiner Serie.
 */
export function comparableContent(components: readonly ICAL.Component[]): string {
  const groups = new Map<string, string[]>();
  for (const component of components) {
    const uid = uidOf(component);
    const group = groups.get(uid) ?? [];
    group.push(contentOf(component));
    groups.set(uid, group);
  }
  return JSON.stringify([...groups.values()].map((group) => JSON.stringify(group.sort())).sort());
}

function contentOf(component: ICAL.Component): string {
  const properties = component
    .getAllProperties()
    .filter(({ name }) => !VOLATILE_PROPERTIES.has(name))
    .map((property) => property.toICALString())
    .sort();
  return JSON.stringify([
    component.name,
    properties,
    comparableContent(component.getAllSubcomponents()),
  ]);
}
