import type ICAL from 'ical.js';
import { readComponents, uidOf } from './components';

export interface CalendarMerge {
  readonly text: string;
  /** Wie viele Termine neu sind und wie viele sich geändert haben; eine Serie zählt einmal. */
  readonly added: number;
  readonly changed: number;
}

/** Ob zwei Kalenderdateien mindestens einen Termin gemeinsam haben. */
export function sharesEvents(a: string, b: string): boolean {
  const known = eventsByUid(readComponents(a));
  return [...eventsByUid(readComponents(b)).keys()].some((uid) => known.has(uid));
}

/**
 * Übernimmt die Termine aus `incoming` in `current`: Gleiche Kennung ersetzt, Neues kommt dazu. Was
 * nur in `current` steht, bleibt, denn ein Export umfasst oft nur einen Zeitraum.
 */
export function mergeCalendars(current: string, incoming: string): CalendarMerge {
  const target = readComponents(current);
  const source = readComponents(incoming);
  const [calendar] = target;
  if (!calendar) throw new Error('Das ist keine Kalenderdatei.');
  const known = eventsByUid(target);
  let added = 0;
  let changed = 0;
  for (const [uid, events] of eventsByUid(source)) {
    const before = known.get(uid);
    if (before && contentOf(before) === contentOf(events)) continue;
    if (before) changed++;
    else added++;
    for (const event of before ?? []) event.parent?.removeSubcomponent(event);
    for (const event of events) calendar.addSubcomponent(event);
  }
  if (added + changed === 0) return { text: current, added, changed };

  const zones = new Set(target.flatMap(zonesOf).map(zoneName));
  for (const zone of source.flatMap(zonesOf)) {
    if (zones.has(zoneName(zone))) continue;
    zones.add(zoneName(zone));
    calendar.addSubcomponent(zone);
  }
  return { text: `${target.map((each) => each.toString()).join('\r\n')}\r\n`, added, changed };
}

function eventsByUid(calendars: readonly ICAL.Component[]): Map<string, ICAL.Component[]> {
  const events = new Map<string, ICAL.Component[]>();
  for (const event of calendars.flatMap((each) => each.getAllSubcomponents('vevent'))) {
    const uid = uidOf(event);
    events.set(uid, [...(events.get(uid) ?? []), event]);
  }
  return events;
}

/** Vergleichbarer Inhalt; `DTSTAMP` ist bei jedem Export neu und sagt nichts über den Termin. */
function contentOf(events: readonly ICAL.Component[]): string {
  return events
    .map((event) => event.toString().replace(/^DTSTAMP[^\r\n]*\r?\n/gm, ''))
    .sort()
    .join('\n');
}

function zonesOf(calendar: ICAL.Component): ICAL.Component[] {
  return calendar.getAllSubcomponents('vtimezone');
}

function zoneName(zone: ICAL.Component): string {
  return zone.getFirstPropertyValue('tzid')?.toString() ?? '';
}
