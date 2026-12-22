import ICAL from 'ical.js';
import { readComponents, uidOf } from './components';
import { linksIn, plainText } from './event-text';

/** Ein Termin an einem bestimmten Tag; bei Serien einer davon. Zeiten sind Ortszeit. */
export interface CalendarOccurrence {
  /** Eindeutig innerhalb eines Kalenders. */
  readonly key: string;
  readonly uid: string;
  /** Leer, wenn der Kalender keinen nennt. */
  readonly title: string;
  readonly location: string;
  /** Einfacher Text, Zeilen mit `\n` getrennt. */
  readonly description: string;
  /** Schlagwörter; Lernplattformen nennen hier oft den Kurs. */
  readonly categories: readonly string[];
  readonly links: readonly string[];
  readonly cancelled: boolean;
  readonly recurring: boolean;
  /** Der Tag laut Serie in Sekunden seit 1970, auch wenn er verlegt ist; sonst `null`. */
  readonly recurrence: number | null;
  readonly allDay: boolean;
  /** Erster und letzter Tag als `JJJJ-MM-TT`. */
  readonly startDay: string;
  readonly endDay: string;
  /** Beginn und Ende in Millisekunden; ganztägig von Mitternacht bis Mitternacht. */
  readonly start: number;
  readonly end: number;
}

export interface Calendar {
  /** Name aus der Datei; `null`, wenn sie keinen nennt. */
  readonly name: string | null;
  /** Anzahl der Termine, eine Serie zählt einmal. */
  readonly eventCount: number;
  /** Alle Termine, die den Zeitraum berühren, der früheste zuerst; `to` gehört nicht dazu. */
  occurrences(from: Date, to: Date): CalendarOccurrence[];
}

/** Mehr Wiederholungen durchläuft Mycel nicht, etwa bei einer Serie „jede Sekunde“. */
const MAX_REPEATS = 20_000;

/** Ein Termin mit den Änderungen an einzelnen Tagen seiner Serie. */
interface Series {
  readonly event: ICAL.Event;
  readonly changes: readonly ICAL.Event[];
}

/** Liest eine Kalenderdatei. Wirft mit Klartext, wenn sie keine ist. */
export function parseCalendar(text: string): Calendar {
  const components = readComponents(text);
  const series = components.flatMap(readSeries);
  const name = components
    .map((component) => component.getFirstPropertyValue('x-wr-calname')?.toString().trim())
    .find(Boolean);
  return {
    name: name ?? null,
    eventCount: series.length,
    occurrences: (from, to) =>
      series
        .flatMap((each, index) => expandReadable(each, from.getTime(), to.getTime(), index))
        .sort((a, b) => a.start - b.start || a.end - b.end || a.title.localeCompare(b.title)),
  };
}

function readSeries(calendar: ICAL.Component): Series[] {
  const main: ICAL.Component[] = [];
  const changes = new Map<string, ICAL.Component[]>();
  for (const component of calendar.getAllSubcomponents('vevent')) {
    // Ohne Beginn lässt sich ein Termin nirgends einordnen.
    if (!component.hasProperty('dtstart')) continue;
    if (component.hasProperty('recurrence-id')) {
      const uid = uidOf(component);
      changes.set(uid, [...(changes.get(uid) ?? []), component]);
    } else {
      main.push(component);
    }
  }
  const series = main.map((component): Series => {
    const own = (changes.get(uidOf(component)) ?? []).map((change) => new ICAL.Event(change));
    changes.delete(uidOf(component));
    // `ical.js` ordnete Änderungen sonst jedem Termin der Datei zu. Was nur einen Tag ändert, fügt
    // `expand` selbst ein; „dieser und alle folgenden“ kann nur die Serie auflösen.
    const exceptions = own.filter((change) => change.modifiesFuture());
    return { event: new ICAL.Event(component, { exceptions }), changes: own };
  });
  // Einladungen zu einem einzelnen Tag einer Serie kommen ohne die Serie.
  const alone = [...changes.values()].flat().map((component): Series => ({
    event: new ICAL.Event(component, { exceptions: [] }),
    changes: [],
  }));
  return [...series, ...alone];
}

/** Ein Termin mit unlesbarem Datum soll nicht den ganzen Kalender kosten. */
function expandReadable(...args: Parameters<typeof expand>): CalendarOccurrence[] {
  try {
    return expand(...args);
  } catch (error) {
    console.warn('Ein Termin lässt sich nicht lesen:', error);
    return [];
  }
}

function expand(
  { event, changes }: Series,
  from: number,
  to: number,
  index: number,
): CalendarOccurrence[] {
  const found: CalendarOccurrence[] = [];
  const add = (item: ICAL.Event, start: ICAL.Time, end: ICAL.Time, day: ICAL.Time | null) => {
    const occurrence = toOccurrence(item, start, end, {
      recurring: event.isRecurring(),
      recurrence: day?.toUnixTime() ?? null,
      index,
    });
    // Ein Termin ohne Dauer zählt an seinem Beginn.
    const last = Math.max(occurrence.end, occurrence.start + 1);
    if (occurrence.start < to && last > from) found.push(occurrence);
  };
  if (!event.isRecurring() || event.isRecurrenceException()) {
    const day = event.isRecurrenceException() ? event.recurrenceId : null;
    add(event, event.startDate, event.endDate, day);
    return found;
  }

  const single = changes.filter((change) => !change.modifiesFuture());
  const changed = new Set(single.map((change) => change.recurrenceId.toUnixTime()));
  for (const change of single) add(change, change.startDate, change.endDate, change.recurrenceId);
  try {
    const iterator = event.iterator();
    for (let count = 0; count < MAX_REPEATS; count++) {
      const time = iterator.next();
      // Eine Verschiebung „ab hier“ kann Termine auch vorziehen, deshalb etwas Spielraum.
      if (!time || time.toJSDate().getTime() >= to + (changes.length > 0 ? SHIFT_MS : 0)) break;
      if (changed.has(time.toUnixTime())) continue;
      const { item, startDate, endDate } = event.getOccurrenceDetails(time);
      add(item, startDate, endDate, time);
    }
  } catch (error) {
    // Eine kaputte Regel soll nicht den ganzen Kalender kosten; der erste Termin steht fest.
    console.warn(`Serie „${event.summary}“ lässt sich nicht auflösen:`, error);
    if (found.length === 0) add(event, event.startDate, event.endDate, null);
  }
  return found;
}

const SHIFT_MS = 31 * 86_400_000;

function toOccurrence(
  event: ICAL.Event,
  start: ICAL.Time,
  end: ICAL.Time,
  {
    recurring,
    recurrence,
    index,
  }: Pick<CalendarOccurrence, 'recurring' | 'recurrence'> & { readonly index: number },
): CalendarOccurrence {
  const text = (name: string) => event.component.getFirstPropertyValue(name)?.toString() ?? '';
  const allDay = start.isDate;
  const startDate = start.toJSDate();
  // Manche Programme setzen das Ende vor den Beginn.
  const endDate = new Date(Math.max(startDate.getTime(), end.toJSDate().getTime()));
  // Das Ende gehört nicht mehr dazu: Bis Mitternacht heißt bis zum Tag davor.
  const last = new Date(Math.max(startDate.getTime(), endDate.getTime() - 1));
  const uid = uidOf(event.component);
  const description = text('description');
  const location = plainText(text('location'));
  return {
    key: `${index}|${uid}|${start.toString()}`,
    uid,
    title: plainText(text('summary')),
    location,
    description: plainText(description),
    categories: event.component
      .getAllProperties('categories')
      .flatMap((property) => property.getValues().map((value) => plainText(String(value)))),
    links: linksIn([
      text('url'),
      text('conference'),
      text('x-google-conference'),
      location,
      description,
    ]),
    cancelled: text('status').toUpperCase() === 'CANCELLED',
    recurring,
    recurrence,
    allDay,
    startDay: dayOf(startDate),
    endDay: dayOf(last),
    start: startDate.getTime(),
    end: endDate.getTime(),
  };
}

/** Der Tag als `JJJJ-MM-TT` in der Zeitzone des Nutzers. */
function dayOf(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
