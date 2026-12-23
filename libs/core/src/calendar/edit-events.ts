import ICAL from 'ical.js';
import { t } from '@mycel/i18n';
import { plainText } from './event-text';
import { readComponents, uidOf } from './components';
import { startsWithin, type Repeat, repeatOf, ruleFor } from './repeat';

/** Ein Termin, wie ihn das Formular zeigt; alle Zeiten sind Ortszeit. */
export interface EventDraft {
  readonly title: string;
  readonly location: string;
  readonly description: string;
  readonly allDay: boolean;
  /** Tage als `JJJJ-MM-TT`, Uhrzeiten als `HH:MM`; ganztägig zählt der letzte Tag mit. */
  readonly startDay: string;
  readonly startTime: string;
  readonly endDay: string;
  readonly endTime: string;
  readonly repeat: Repeat;
  /** Letzter Tag der Serie; leer, wenn sie kein Ende hat. */
  readonly until: string;
}

/** Welcher Termin einer Datei gemeint ist. */
export interface EventTarget {
  readonly uid: string;
  /** Ein einzelner Tag einer Serie, siehe `CalendarOccurrence.recurrence`; `null` für die ganze. */
  readonly recurrence: number | null;
}

const EMPTY_CALENDAR = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Mycel//Kalender//DE',
  'END:VCALENDAR',
  '',
].join('\r\n');

/** Trägt einen neuen Termin ein; ohne `text` in einen neuen Kalender. */
export function addEvent(text: string | null, draft: EventDraft): string {
  const calendars = readComponents(text ?? EMPTY_CALENDAR);
  const event = new ICAL.Component('vevent');
  event.addPropertyWithValue('uid', crypto.randomUUID());
  apply(event, null, draft);
  calendars[0]!.addSubcomponent(event);
  return write(calendars);
}

/** Liest einen Termin für das Formular. */
export function readEvent(text: string, target: EventTarget): EventDraft {
  return draftOf(find(readComponents(text), target));
}

/**
 * Übernimmt die Änderungen an einem Termin. Was gleich blieb, bleibt in der Datei unberührt, etwa
 * eine Beschreibung mit HTML. Ein einzelner Tag einer Serie wird zur Ausnahme.
 */
export function changeEvent(text: string, target: EventTarget, draft: EventDraft): string {
  const calendars = readComponents(text);
  const found = find(calendars, target);
  const before = draftOf(found);
  const component = found.component ?? addException(found);
  const { series } = found;
  if (component !== series?.main) {
    apply(component, before, draft);
    return write(calendars);
  }
  const oldStart = startOf(component);
  apply(component, before, draft);
  if (before.repeat !== draft.repeat) {
    // Ausnahmen gehören zu Tagen, die es in der neuen Serie nicht mehr gibt.
    component.removeAllProperties('exdate');
    dropExceptions(series, () => true);
  } else {
    if (hasNewTime(before, draft)) moveExceptions(series, oldStart, startOf(component));
    if (before.until !== draft.until) {
      dropExceptions(series, (time) => !startsWithin(time, draft.until));
    }
  }
  return write(calendars);
}

/** Entfernt einen Termin, einen einzelnen Tag einer Serie oder die ganze Serie. */
export function removeEvent(text: string, target: EventTarget): string {
  const calendars = readComponents(text);
  const { series, component, time } = find(calendars, target);
  if (target.recurrence === null) {
    for (const each of [series!.main, ...series!.exceptions]) each.parent.removeSubcomponent(each);
    return write(calendars);
  }
  component?.parent.removeSubcomponent(component);
  if (series && time) {
    setTime(series.main, 'exdate', time, true);
    touch(series.main);
  }
  return write(calendars);
}

interface Series {
  readonly main: ICAL.Component;
  /** Geänderte Tage der Serie. */
  readonly exceptions: readonly ICAL.Component[];
}

interface Found {
  /** Fehlt bei der Einladung zu einem einzelnen Tag einer fremden Serie. */
  readonly series: Series | null;
  /** Was den Termin beschreibt; `null` für einen Tag, der noch keine Ausnahme ist. */
  readonly component: ICAL.Component | null;
  /** Der Tag laut Serie; `null`, wenn die ganze Serie gemeint ist. */
  readonly time: ICAL.Time | null;
}

function find(calendars: readonly ICAL.Component[], { uid, recurrence }: EventTarget): Found {
  const all = calendars
    .flatMap((calendar) => calendar.getAllSubcomponents('vevent'))
    .filter((event) => event.hasProperty('dtstart') && uidOf(event) === uid);
  const main = all.find((event) => !event.hasProperty('recurrence-id'));
  const exceptions = all.filter((event) => event.hasProperty('recurrence-id'));
  const series = main ? { main, exceptions } : null;
  if (recurrence === null) {
    if (series) return { series, component: series.main, time: null };
  } else {
    const component =
      exceptions.find((each) => exceptionTime(each).toUnixTime() === recurrence) ?? null;
    const time = main ? timeInSeries(main, recurrence) : null;
    if (component || time) return { series, component, time };
  }
  throw new Error(t('calendarErrors.eventGone'));
}

function timeInSeries(main: ICAL.Component, recurrence: number): ICAL.Time | null {
  const iterator = new ICAL.Event(main, { exceptions: [] }).iterator();
  for (let time = iterator.next(); time; time = iterator.next()) {
    if (time.toUnixTime() === recurrence) return time;
    if (time.toUnixTime() > recurrence) break;
  }
  return null;
}

function draftOf({ series, component, time }: Found): EventDraft {
  const source = component ?? series!.main;
  const event = new ICAL.Event(source, { exceptions: [] });
  const { startDate, endDate } = component || !time ? event : event.getOccurrenceDetails(time);
  const allDay = startDate.isDate;
  const start = startDate.toJSDate();
  // Ganztägig gehört der Tag des Endes nicht mehr dazu.
  const end = new Date(endDate.toJSDate().getTime() - (allDay ? 1 : 0));
  const last = end < start ? start : end;
  const text = (name: string) => plainText(source.getFirstPropertyValue(name)?.toString() ?? '');
  return {
    title: text('summary'),
    location: text('location'),
    description: text('description'),
    allDay,
    startDay: dayText(start),
    startTime: allDay ? '' : clockText(start),
    endDay: dayText(last),
    endTime: allDay ? '' : clockText(last),
    ...(time || source !== series?.main ? { repeat: 'none', until: '' } : repeatOf(source)),
  };
}

function apply(component: ICAL.Component, before: EventDraft | null, draft: EventDraft): void {
  const texts = { summary: 'title', location: 'location', description: 'description' } as const;
  for (const [name, key] of Object.entries(texts)) {
    const value = draft[key].trim();
    if (value === (before?.[key] ?? '')) continue;
    if (value) component.updatePropertyWithValue(name, value);
    else component.removeAllProperties(name);
    // Die HTML-Fassung daneben zeigte sonst in anderen Programmen den alten Text.
    if (name === 'description') component.removeAllProperties('x-alt-desc');
  }
  const isMoved = !before || hasNewTime(before, draft);
  if (isMoved) {
    // Die Zeitzone des Termins bleibt; neue Termine gelten in Ortszeit.
    const zone = before ? startOf(component).zone : ICAL.Timezone.localTimezone;
    const end = draft.allDay ? nextDay(draft.endDay) : draft.endDay;
    component.removeAllProperties('duration');
    setTime(component, 'dtstart', timeOf(draft.startDay, draft.startTime, draft.allDay, zone));
    setTime(component, 'dtend', timeOf(end, draft.endTime, draft.allDay, zone));
  }
  const hasNewRule = draft.repeat !== (before?.repeat ?? 'none') || draft.until !== before?.until;
  if (hasNewRule || (isMoved && draft.repeat !== 'none')) {
    const rule = ruleFor(component, draft.repeat, draft.until);
    if (draft.repeat !== 'keep') {
      component.removeAllProperties('rrule');
      component.removeAllProperties('rdate');
    }
    if (rule) component.updatePropertyWithValue('rrule', rule);
  }
  touch(component);
}

function hasNewTime(before: EventDraft, draft: EventDraft): boolean {
  const keys = ['allDay', 'startDay', 'startTime', 'endDay', 'endTime'] as const;
  return keys.some((key) => before[key] !== draft[key]);
}

/** Macht aus einem Tag der Serie eine Ausnahme mit denselben Angaben. */
function addException({ series, time }: Found): ICAL.Component {
  const { main } = series!;
  const { startDate, endDate } = new ICAL.Event(main, { exceptions: [] }).getOccurrenceDetails(
    time!,
  );
  const copy = new ICAL.Component(structuredClone(main.toJSON()) as unknown[]);
  for (const name of ['rrule', 'rdate', 'exdate', 'duration']) copy.removeAllProperties(name);
  // An den Kalender hängen, bevor Zeiten gelesen werden: Er kennt die Zeitzonen.
  main.parent.addSubcomponent(copy);
  setTime(copy, 'recurrence-id', time!);
  setTime(copy, 'dtstart', startDate);
  setTime(copy, 'dtend', endDate);
  return copy;
}

function dropExceptions({ exceptions }: Series, isGone: (time: ICAL.Time) => boolean): void {
  for (const each of exceptions) {
    if (isGone(exceptionTime(each))) each.parent.removeSubcomponent(each);
  }
}

/** Ausnahmen nennen den Tag samt Uhrzeit der Serie; rückt sie, müssen sie mitrücken. */
function moveExceptions({ main, exceptions }: Series, from: ICAL.Time, to: ICAL.Time): void {
  const days = Math.round((dayNumber(to) - dayNumber(from)) / DAY_MS);
  const moved = (time: ICAL.Time) => {
    const inZone = time.isDate || from.isDate ? time : time.convertToZone(from.zone);
    const next = to.clone();
    const day = new Date(dayNumber(inZone) + days * DAY_MS);
    next.year = day.getUTCFullYear();
    next.month = day.getUTCMonth() + 1;
    next.day = day.getUTCDate();
    return next;
  };
  const dropped = main
    .getAllProperties('exdate')
    .flatMap((property) => property.getValues() as ICAL.Time[]);
  main.removeAllProperties('exdate');
  for (const time of dropped) setTime(main, 'exdate', moved(time), true);
  for (const each of exceptions) setTime(each, 'recurrence-id', moved(exceptionTime(each)));
}

const DAY_MS = 86_400_000;

function dayNumber({ year, month, day }: ICAL.Time): number {
  return Date.UTC(year, month - 1, day);
}

function startOf(component: ICAL.Component): ICAL.Time {
  return component.getFirstPropertyValue('dtstart') as ICAL.Time;
}

function exceptionTime(component: ICAL.Component): ICAL.Time {
  return component.getFirstPropertyValue('recurrence-id') as ICAL.Time;
}

/** Setzt eine Zeit samt Zeitzone; mit `add` zusätzlich zu vorhandenen. */
function setTime(component: ICAL.Component, name: string, time: ICAL.Time, add = false): void {
  if (!add) component.removeAllProperties(name);
  const property = new ICAL.Property(name, component);
  const { localTimezone, utcTimezone } = ICAL.Timezone;
  if (!time.isDate && time.zone !== localTimezone && time.zone !== utcTimezone) {
    property.setParameter('tzid', time.zone.tzid);
  }
  property.setValue(time);
  component.addProperty(property);
}

function timeOf(day: string, clock: string, allDay: boolean, zone: ICAL.Timezone): ICAL.Time {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  if (allDay) return ICAL.Time.fromData({ year, month, day: date, isDate: true });
  const { localTimezone, utcTimezone } = ICAL.Timezone;
  if (zone === localTimezone) {
    const [hour, minute] = clock.split(':').map(Number) as [number, number];
    return ICAL.Time.fromData({ year, month, day: date, hour, minute, second: 0 }, localTimezone);
  }
  const time = ICAL.Time.fromJSDate(new Date(`${day}T${clock}`), true);
  return zone === utcTimezone ? time : time.convertToZone(zone);
}

function touch(component: ICAL.Component): void {
  const now = ICAL.Time.fromJSDate(new Date(), true);
  component.updatePropertyWithValue('dtstamp', now);
  component.updatePropertyWithValue('last-modified', now);
  const sequence = Number(component.getFirstPropertyValue('sequence') ?? -1);
  component.updatePropertyWithValue('sequence', sequence + 1);
}

function write(calendars: readonly ICAL.Component[]): string {
  return `${calendars.map((each) => each.toString()).join('\r\n')}\r\n`;
}

function nextDay(day: string): string {
  return new Date(Date.parse(day) + DAY_MS).toISOString().slice(0, 10);
}

function dayText(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function clockText(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
