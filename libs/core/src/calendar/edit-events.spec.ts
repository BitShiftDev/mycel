import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCalendar, type CalendarOccurrence } from './calendar';
import {
  addEvent,
  changeEvent,
  readEvent,
  removeEvent,
  type EventDraft,
  type EventTarget,
} from './edit-events';

const timeZone = process.env['TZ'];
beforeAll(() => {
  process.env['TZ'] = 'Europe/Berlin';
});
afterAll(() => {
  if (timeZone === undefined) delete process.env['TZ'];
  else process.env['TZ'] = timeZone;
});

const DRAFT: EventDraft = {
  title: 'Pilzkunde',
  location: 'Raum 3',
  description: 'Lupe, Messer; Korb\nmitbringen',
  allDay: false,
  startDay: '2026-03-18',
  startTime: '18:00',
  endDay: '2026-03-18',
  endTime: '21:15',
  repeat: 'none',
  until: '',
};

function all(text: string): CalendarOccurrence[] {
  return parseCalendar(text).occurrences(
    new Date('2026-01-01T00:00'),
    new Date('2027-01-01T00:00'),
  );
}

const pad = (value: number) => String(value).padStart(2, '0');

/** „03-18 18:00–21:15 Pilzkunde“, ganztägig „03-18–03-20 Exkursion“. */
function list(text: string): string[] {
  const clock = (time: number) => {
    const date = new Date(time);
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };
  return all(text).map(({ allDay, startDay, endDay, start, end, title }) =>
    allDay
      ? `${startDay.slice(5)}–${endDay.slice(5)} ${title}`
      : `${startDay.slice(5)} ${clock(start)}–${clock(end)} ${title}`,
  );
}

function target(text: string, index: number, whole = false): EventTarget {
  const { uid, recurrence } = all(text)[index]!;
  return { uid, recurrence: whole ? null : recurrence };
}

function edit(text: string, which: EventTarget, patch: Partial<EventDraft>): string {
  return changeEvent(text, which, { ...readEvent(text, which), ...patch });
}

const lines = (text: string) => text.replace(/\r\n /g, '').split('\r\n');

/** Ein Kalender aus einem anderen Programm. */
function foreign(...event: string[]): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:fremd',
    ...event,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

describe('Termine anlegen und ändern', () => {
  it('trägt Termine ein und liest sie unverändert zurück', () => {
    const one = addEvent(null, DRAFT);
    const trip = { ...DRAFT, title: 'Exkursion', allDay: true, startTime: '', endTime: '' };
    const two = addEvent(one, { ...trip, startDay: '2026-04-01', endDay: '2026-04-03' });
    expect(list(two)).toEqual(['03-18 18:00–21:15 Pilzkunde', '04-01–04-03 Exkursion']);
    expect(readEvent(two, target(two, 0))).toEqual(DRAFT);
    expect(readEvent(two, target(two, 1))).toMatchObject({
      allDay: true,
      startDay: '2026-04-01',
      endDay: '2026-04-03',
    });
    expect(lines(two)).toContain('DTSTART:20260318T180000');
    expect(lines(two)).toContain('DTEND;VALUE=DATE:20260404');
  });

  it('ändert nur, was sich geändert hat', () => {
    const text = foreign(
      'DTSTART;TZID=America/New_York:20260318T130000',
      'DURATION:PT1H',
      'SUMMARY:Alt',
      'DESCRIPTION:<b>Fett</b> bleibt',
      'X-EIGENES:bleibt auch',
    );
    expect(list(text)).toEqual(['03-18 18:00–19:00 Alt']);
    const renamed = edit(text, target(text, 0), { title: 'Neu', location: 'Aula' });
    expect(lines(renamed)).toEqual(
      expect.arrayContaining([
        'DTSTART;TZID=America/New_York:20260318T130000',
        'DURATION:PT1H',
        'DESCRIPTION:<b>Fett</b> bleibt',
        'X-EIGENES:bleibt auch',
        'LOCATION:Aula',
        'SEQUENCE:0',
      ]),
    );
    // Verschoben wird in Ortszeit, gespeichert in der Zeitzone des Termins.
    const moved = edit(renamed, target(renamed, 0), { startTime: '19:00', endTime: '20:30' });
    expect(lines(moved)).toContain('DTSTART;TZID=America/New_York:20260318T140000');
    expect(list(moved)).toEqual(['03-18 19:00–20:30 Neu']);
    expect(edit(moved, target(moved, 0), { location: '' })).not.toContain('LOCATION');
  });

  it('wechselt zwischen ganztägig und Uhrzeit', () => {
    const text = addEvent(null, { ...DRAFT, repeat: 'weekly', until: '2026-04-01' });
    const days = edit(text, target(text, 0, true), { allDay: true });
    expect(list(days)).toHaveLength(3);
    expect(lines(days)).toContain('RRULE:FREQ=WEEKLY;UNTIL=20260401');
    const back = edit(days, target(days, 0, true), {
      allDay: false,
      startTime: '08:00',
      endTime: '09:00',
    });
    expect(list(back)[2]).toBe('04-01 08:00–09:00 Pilzkunde');
  });
});

describe('Serien', () => {
  // Am 29. März beginnt die Sommerzeit; die Uhrzeit bleibt.
  const weekly = () => addEvent(null, { ...DRAFT, repeat: 'weekly', until: '2026-04-08' });

  it('wiederholt bis zum letzten Tag, über die Zeitumstellung hinweg', () => {
    expect(list(weekly())).toEqual([
      '03-18 18:00–21:15 Pilzkunde',
      '03-25 18:00–21:15 Pilzkunde',
      '04-01 18:00–21:15 Pilzkunde',
      '04-08 18:00–21:15 Pilzkunde',
    ]);
    const count = (repeat: EventDraft['repeat']) =>
      all(addEvent(null, { ...DRAFT, repeat })).length;
    expect([count('biweekly'), count('monthly'), count('yearly')]).toEqual([21, 10, 1]);
  });

  it('ändert und löscht einzelne Tage', () => {
    let text = weekly();
    text = edit(text, target(text, 1), {
      startDay: '2026-03-26',
      endDay: '2026-03-26',
      title: 'Ersatz',
    });
    text = removeEvent(text, target(text, 2));
    expect(list(text)).toEqual([
      '03-18 18:00–21:15 Pilzkunde',
      '03-26 18:00–21:15 Ersatz',
      '04-08 18:00–21:15 Pilzkunde',
    ]);
    // Ein schon geänderter Tag bleibt dieselbe Ausnahme.
    text = edit(text, target(text, 1), { location: 'Wald' });
    expect(text.match(/RECURRENCE-ID/g)).toHaveLength(1);
    expect(readEvent(text, target(text, 1))).toMatchObject({
      title: 'Ersatz',
      location: 'Wald',
      repeat: 'none',
    });
    text = removeEvent(text, target(text, 1));
    expect(list(text)).toHaveLength(2);
  });

  it('rückt Ausnahmen mit, wenn die ganze Serie rückt', () => {
    let text = weekly();
    text = edit(text, target(text, 1), { title: 'Ersatz' });
    text = removeEvent(text, target(text, 2));
    text = edit(text, target(text, 0, true), {
      startDay: '2026-03-19',
      endDay: '2026-03-19',
      startTime: '17:00',
    });
    // Die Ausnahme behält ihre eigene Zeit, der gelöschte Tag bleibt gelöscht.
    expect(list(text)).toEqual(['03-19 17:00–21:15 Pilzkunde', '03-25 18:00–21:15 Ersatz']);
    expect(lines(text)).toContain('RECURRENCE-ID:20260326T170000');
    expect(lines(text)).toContain('EXDATE:20260402T170000');
  });

  it('ändert Rhythmus und Ende', () => {
    let text = weekly();
    text = edit(text, target(text, 3), { title: 'Ersatz' });
    const shorter = edit(text, target(text, 0, true), { until: '2026-03-31' });
    expect(list(shorter)).toHaveLength(2);
    const once = edit(text, target(text, 0, true), { repeat: 'none', until: '' });
    expect(list(once)).toEqual(['03-18 18:00–21:15 Pilzkunde']);
    expect(all(removeEvent(text, target(text, 0, true)))).toEqual([]);
  });

  it('erkennt fremde Regeln oder lässt sie stehen', () => {
    const zone = 'DTSTART;TZID=Europe/Berlin:20260318T180000';
    const repeat = (rule: string) => {
      const text = foreign(zone, 'DTEND;TZID=Europe/Berlin:20260318T200000', `RRULE:${rule}`);
      return { text, draft: readEvent(text, { uid: 'fremd', recurrence: null }) };
    };
    expect(repeat('FREQ=WEEKLY;BYDAY=WE;UNTIL=20260401T160000Z').draft).toMatchObject({
      repeat: 'weekly',
      until: '2026-04-01',
    });
    expect(repeat('FREQ=WEEKLY;BYDAY=MO,WE').draft.repeat).toBe('keep');
    expect(repeat('FREQ=WEEKLY;COUNT=3').draft.repeat).toBe('keep');
    const { text } = repeat('FREQ=MONTHLY;BYDAY=3WE;COUNT=2');
    const moved = edit(text, { uid: 'fremd', recurrence: null }, { startTime: '17:00' });
    expect(lines(moved)).toContain('RRULE:FREQ=MONTHLY;BYDAY=3WE;COUNT=2');
    expect(list(moved)).toEqual(['03-18 17:00–20:00 ', '04-15 17:00–20:00 ']);

    // In einer Zone gilt das Ende in UTC, sonst lehnen andere Programme die Datei ab.
    const until = edit(
      repeat('FREQ=WEEKLY').text,
      { uid: 'fremd', recurrence: null },
      {
        until: '2026-04-01',
      },
    );
    expect(lines(until)).toContain('RRULE:FREQ=WEEKLY;UNTIL=20260401T215959Z');
    expect(list(until)).toHaveLength(3);
    const single = removeEvent(until, target(until, 1));
    expect(lines(single)).toContain('EXDATE;TZID=Europe/Berlin:20260325T180000');
    expect(list(single)).toHaveLength(2);
  });

  it('meldet einen Termin, den es nicht mehr gibt', () => {
    expect(() => removeEvent(weekly(), { uid: 'weg', recurrence: null })).toThrow(
      'Den Termin gibt es in der Datei nicht mehr.',
    );
  });
});
