import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseCalendar, type CalendarOccurrence } from './calendar';
import { mergeCalendars, sharesEvents } from './merge-calendars';

const BERLIN = `BEGIN:VTIMEZONE
TZID:Europe/Berlin
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
END:VTIMEZONE`;

function calendar(...parts: string[]): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test', ...parts, 'END:VCALENDAR', '']
    .join('\n')
    .replaceAll('\n', '\r\n');
}

function event(uid: string, ...lines: string[]): string {
  return ['BEGIN:VEVENT', `UID:${uid}`, ...lines, 'END:VEVENT'].join('\n');
}

function between(text: string, from: string, to: string): CalendarOccurrence[] {
  return parseCalendar(text).occurrences(new Date(`${from}T00:00`), new Date(`${to}T00:00`));
}

/** Beginn und Ende als Ortszeit, dahinter der Titel. */
function summaries(occurrences: readonly CalendarOccurrence[]): string[] {
  const time = (ms: number) => new Date(ms).toLocaleTimeString('de', { timeStyle: 'short' });
  return occurrences.map(({ startDay, start, end, allDay, title }) =>
    allDay ? `${startDay} ${title}` : `${startDay} ${time(start)}–${time(end)} ${title}`,
  );
}

const WEEKLY = [
  event(
    'reihe',
    'DTSTART;TZID=Europe/Berlin:20261020T180000',
    'DTEND;TZID=Europe/Berlin:20261020T211500',
    'RRULE:FREQ=WEEKLY;UNTIL=20261117T170000Z',
    'EXDATE;TZID=Europe/Berlin:20261027T180000',
    'SUMMARY:Pilzkunde',
  ),
  event(
    'reihe',
    'RECURRENCE-ID;TZID=Europe/Berlin:20261103T180000',
    'DTSTART;TZID=Europe/Berlin:20261104T190000',
    'DTEND;TZID=Europe/Berlin:20261104T200000',
    'SUMMARY:Pilzkunde (verlegt)',
  ),
];
const WEEKLY_IN_BERLIN = [
  '2026-10-20 18:00–21:15 Pilzkunde',
  '2026-11-04 19:00–20:00 Pilzkunde (verlegt)',
  '2026-11-10 18:00–21:15 Pilzkunde',
  '2026-11-17 18:00–21:15 Pilzkunde',
];

describe('parseCalendar', () => {
  const zone = process.env['TZ'];
  beforeAll(() => void (process.env['TZ'] = 'Europe/Berlin'));
  afterAll(() => {
    if (zone === undefined) delete process.env['TZ'];
    else process.env['TZ'] = zone;
  });

  it('löst Serien mit Ausfall, Verlegung und Zeitumstellung auf', () => {
    const text = calendar(BERLIN, ...WEEKLY);
    expect(summaries(between(text, '2026-10-01', '2027-01-01'))).toEqual(WEEKLY_IN_BERLIN);
    expect(parseCalendar(text).eventCount).toBe(1);
  });

  it('kennt Zeitzonen, die der Datei fehlen, auch mit Windows-Namen und Pfad', () => {
    const plain = calendar(...WEEKLY);
    expect(summaries(between(plain, '2026-10-01', '2027-01-01'))).toEqual(WEEKLY_IN_BERLIN);
    for (const name of ['"W. Europe Standard Time"', '/example.org/20260101/Europe/Berlin']) {
      const renamed = plain.replaceAll('TZID=Europe/Berlin', `TZID=${name}`);
      expect(summaries(between(renamed, '2026-10-01', '2027-01-01'))).toEqual(WEEKLY_IN_BERLIN);
    }
    const tokyo = calendar(event('a', 'DTSTART;TZID=Asia/Tokyo:20261224T020000', 'SUMMARY:Anruf'));
    expect(summaries(between(tokyo, '2026-12-01', '2027-01-01'))).toEqual([
      '2026-12-23 18:00–18:00 Anruf',
    ]);
  });

  it('nimmt Zeiten in UTC und ohne Zone, bei unbekannter Zone die Ortszeit', () => {
    const text = calendar(
      event('a', 'DTSTART:20260701T080000Z', 'DURATION:PT90M', 'SUMMARY:UTC'),
      event('b', 'DTSTART:20260702T080000', 'DTEND:20260702T090000', 'SUMMARY:Ortszeit'),
      event('c', 'DTSTART;TZID=Mond:20260703T080000', 'SUMMARY:Unbekannt'),
    );
    expect(summaries(between(text, '2026-07-01', '2026-08-01'))).toEqual([
      '2026-07-01 10:00–11:30 UTC',
      '2026-07-02 08:00–09:00 Ortszeit',
      '2026-07-03 08:00–08:00 Unbekannt',
    ]);
  });

  it('zählt den letzten Tag ganztägiger und nächtlicher Termine richtig', () => {
    const text = calendar(
      event('a', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261227', 'SUMMARY:Weihnachten'),
      event('b', 'DTSTART;VALUE=DATE:20261231', 'SUMMARY:Silvester'),
      event('c', 'DTSTART:20261230T200000', 'DTEND:20261231T000000', 'SUMMARY:Bis Mitternacht'),
      event('d', 'DTSTART:20261228T200000', 'DTEND:20261228T190000', 'SUMMARY:Verdreht'),
    );
    const days = between(text, '2026-12-01', '2027-01-01').map(
      ({ title, allDay, startDay, endDay }) => [title, allDay, startDay, endDay],
    );
    expect(days).toEqual([
      ['Weihnachten', true, '2026-12-24', '2026-12-26'],
      ['Verdreht', false, '2026-12-28', '2026-12-28'],
      ['Bis Mitternacht', false, '2026-12-30', '2026-12-30'],
      ['Silvester', true, '2026-12-31', '2026-12-31'],
    ]);
    // Ein laufender Termin gehört in den Zeitraum, ein eben beendeter nicht.
    expect(between(text, '2026-12-26', '2026-12-27')).toHaveLength(1);
    expect(between(text, '2026-12-27', '2026-12-28')).toEqual([]);
  });

  it('findet Termine, die von außerhalb in den Zeitraum verlegt sind', () => {
    const text = calendar(
      event('a', 'DTSTART:20260105T100000', 'RRULE:FREQ=MONTHLY;COUNT=12', 'SUMMARY:Treffen'),
      event('a', 'RECURRENCE-ID:20261005T100000', 'DTSTART:20260310T100000', 'SUMMARY:Vorgezogen'),
      event('b', 'RECURRENCE-ID:20260311T100000', 'DTSTART:20260312T100000', 'SUMMARY:Einzeln'),
    );
    expect(summaries(between(text, '2026-03-06', '2026-03-31'))).toEqual([
      '2026-03-10 10:00–10:00 Vorgezogen',
      '2026-03-12 10:00–10:00 Einzeln',
    ]);
    expect(between(text, '2026-10-01', '2026-11-01')).toEqual([]);
  });

  it('verschiebt „diesen und alle folgenden“ Termine einer Serie', () => {
    const text = calendar(
      event('a', 'DTSTART:20260601T100000', 'RRULE:FREQ=DAILY;COUNT=4', 'SUMMARY:Früh'),
      event(
        'a',
        'RECURRENCE-ID;RANGE=THISANDFUTURE:20260603T100000',
        'DTSTART:20260603T150000',
        'SUMMARY:Spät',
      ),
    );
    expect(summaries(between(text, '2026-06-01', '2026-07-01'))).toEqual([
      '2026-06-01 10:00–10:00 Früh',
      '2026-06-02 10:00–10:00 Früh',
      '2026-06-03 15:00–15:00 Spät',
      '2026-06-04 15:00–15:00 Spät',
    ]);
  });

  it('liest Text, Links und Absagen', () => {
    const text = calendar(
      'X-WR-CALNAME:Mein Studium',
      event(
        'a',
        'DTSTART:20260601T100000',
        'SUMMARY:Boden\\, Wald & Wiese',
        'LOCATION:Raum 3',
        'STATUS:CANCELLED',
        'DESCRIPTION:Dr. Morchel<br><a href="https://example.org/raum?a=1&amp;b=2">Webi',
        ' nar</a>\\nMehr: https://example.org/info.',
      ),
    );
    expect(parseCalendar(text).name).toBe('Mein Studium');
    expect(between(text, '2026-06-01', '2026-06-02')).toMatchObject([
      {
        title: 'Boden, Wald & Wiese',
        location: 'Raum 3',
        cancelled: true,
        recurring: false,
        description: 'Dr. Morchel\nWebinar\nMehr: https://example.org/info.',
        links: ['https://example.org/raum?a=1&b=2', 'https://example.org/info'],
      },
    ]);
  });

  it('bleibt bei endlosen und kaputten Serien benutzbar', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const text = calendar(
      event('a', 'DTSTART:20260101T000000', 'RRULE:FREQ=SECONDLY', 'SUMMARY:Sekunde'),
      event(
        'b',
        'DTSTART:20260601T100000',
        'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30',
        'SUMMARY:Nie',
      ),
      event('c', 'SUMMARY:Ohne Beginn'),
      event('d', 'DTSTART:20260602T100000', 'SUMMARY:Gut'),
    );
    expect(summaries(between(text, '2026-06-02', '2026-06-03'))).toEqual([
      '2026-06-02 10:00–10:00 Gut',
    ]);
    warn.mockRestore();
  });

  it('weist anderes als Kalender mit Klartext ab', () => {
    expect(() => parseCalendar('<html>Anmelden</html>')).toThrow('Das ist keine Kalenderdatei.');
    expect(() => parseCalendar('BEGIN:VCALENDAR\r\nkaputt\r\n')).toThrow('beschädigt');
    expect(parseCalendar(`\uFEFF${calendar()}`).eventCount).toBe(0);
    expect(parseCalendar(calendar() + calendar(event('a', 'DTSTART:20260601'))).eventCount).toBe(1);
  });
});

it('überspringt einen Termin mit unlesbarem Datum statt den ganzen Kalender', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const text = calendar(
    event('kaputt', 'DTSTART:20260601T', 'SUMMARY:Kaputt'),
    event('heil', 'DTSTART:20260601T100000', 'SUMMARY:Heil'),
  );
  expect(between(text, '2026-06-01', '2026-06-02').map(({ title }) => title)).toEqual(['Heil']);
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});

describe('mergeCalendars', () => {
  const lesson = (uid: string, title: string, stamp = '20260101T000000Z') =>
    event(uid, `DTSTAMP:${stamp}`, 'DTSTART:20260601T100000', `SUMMARY:${title}`, 'X-RAUM:7');

  it('ersetzt geänderte Termine, ergänzt neue und behält alle anderen', () => {
    const current = calendar('X-WR-CALNAME:Uni', lesson('a', 'Alt'), lesson('b', 'Bleibt'));
    const incoming = calendar(BERLIN, lesson('a', 'Neu'), lesson('c', 'Dazu'));
    expect(sharesEvents(current, incoming)).toBe(true);
    const { text, added, changed } = mergeCalendars(current, incoming);
    expect({ added, changed }).toEqual({ added: 1, changed: 1 });
    expect(
      between(text, '2026-06-01', '2026-06-02')
        .map(({ title }) => title)
        .sort(),
    ).toEqual(['Bleibt', 'Dazu', 'Neu']);
    expect(parseCalendar(text).name).toBe('Uni');
    expect(text).toContain('X-RAUM:7');
    expect(text.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
    expect(mergeCalendars(text, incoming)).toEqual({ text, added: 0, changed: 0 });
  });

  it('lässt die Datei unberührt, wenn sich nur der Zeitstempel des Exports unterscheidet', () => {
    const current = calendar(lesson('a', 'Gleich'));
    const incoming = calendar(lesson('a', 'Gleich', '20260202T000000Z'));
    expect(mergeCalendars(current, incoming)).toEqual({ text: current, added: 0, changed: 0 });
    expect(sharesEvents(current, calendar(lesson('z', 'Fremd')))).toBe(false);
  });
});
