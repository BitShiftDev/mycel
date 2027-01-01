import { t } from '@mycel/i18n';
import { comparableContent, readComponents } from './components';

/**
 * Adresse zum Abrufen aus einem eingegebenen Link. `webcal:` ist nur das Kennzeichen für ein Abo;
 * abgerufen wird über HTTPS. Wirft mit Klartext, der den Link nicht wiederholt: Er enthält oft einen
 * persönlichen Schlüssel, und Fehler landen im Fehlerbericht.
 */
export function feedUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim().replace(/^webcals?:/i, 'https:'));
  } catch {
    throw new Error(t('calendarErrors.incompleteLink'));
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(t('calendarErrors.wrongLink'));
  }
  if (url.username || url.password) {
    throw new Error(t('calendarErrors.linkWithPassword'));
  }
  url.hash = '';
  return url.href;
}

/** Angaben, in denen Anbieter die Adresse des Kalenders selbst wiederholen. */
const ADDRESS_PROPERTIES = new Set(['source', 'url', 'x-original-url']);

/**
 * Der abgerufene Kalender, wie er in den Vault kommt: ohne den Link, unter dem er liegt, denn der
 * Vault wird oft synchronisiert oder geteilt. Wirft mit Klartext, wenn es kein Kalender ist.
 */
export function feedText(text: string, url: string): string {
  const address = url.replace(/^https?:\/\//, '');
  const calendars = readComponents(text);
  if (calendars.length === 0) throw new Error(t('calendarErrors.noCalendar'));
  let removed = false;
  for (const calendar of calendars) {
    for (const property of [...calendar.getAllProperties()]) {
      const repeatsAddress =
        ADDRESS_PROPERTIES.has(property.name) || property.getValues().join(' ').includes(address);
      if (repeatsAddress) removed = calendar.removeProperty(property) || removed;
    }
  }
  return removed ? `${calendars.map((each) => each.toString()).join('\r\n')}\r\n` : text;
}

/** Ob beide Dateien dasselbe sagen; Zeitstempel, Kennungen und Reihenfolge zählen nicht. */
export function sameCalendar(a: string, b: string): boolean {
  const content = (text: string) => comparableContent(readComponents(text));
  return a === b || content(a) === content(b);
}
