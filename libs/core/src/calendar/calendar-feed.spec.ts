import { describe, expect, it } from 'vitest';
import { feedText, feedUrl, sameCalendar } from './calendar-feed';

const URL =
  'https://example.org/ical?token=geheim-1234567890-abcdefghijklmnopqrstuvwxyz-0987654321';

function feed(stamp: string, ...calendarLines: string[]): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    ...calendarLines,
    'BEGIN:VEVENT',
    'UID:a',
    `DTSTAMP:${stamp}`,
    `LAST-MODIFIED:${stamp}`,
    'DTSTART:20261223T180000Z',
    'SUMMARY:Pilzkunde',
    'URL:https://example.org/webinar/42',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

describe('feedUrl', () => {
  it('ruft webcal über HTTPS ab', () => {
    expect(feedUrl(' webcal://example.org/a.ics?t=1 ')).toBe('https://example.org/a.ics?t=1');
    expect(feedUrl('WEBCALS://example.org/a.ics#x')).toBe('https://example.org/a.ics');
    expect(feedUrl('http://example.org/a.ics')).toBe('http://example.org/a.ics');
  });

  it('lehnt anderes ab, ohne den Link zu wiederholen', () => {
    for (const input of ['geheim', 'file:///geheim', 'https://ich:geheim@example.org/']) {
      let message = '';
      try {
        feedUrl(input);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).not.toBe('');
      expect(message).not.toContain('geheim');
    }
  });
});

describe('feedText', () => {
  it('entfernt den Link des Kalenders, nicht die Links der Termine', () => {
    // Lange Zeilen bricht das Format um; der Link steht dann nicht am Stück im Text.
    const folded = `X-WR-CALDESC:Von ${URL}`.replace(/(.{70})/g, '$1\r\n ');
    const text = feedText(
      feed('20261201T000000Z', `SOURCE;VALUE=URI:${URL}`, `X-ORIGINAL-URL:${URL}`, folded),
      URL,
    );
    expect(text.replace(/\r\n /g, '')).not.toContain('geheim');
    expect(text).toContain('https://example.org/webinar/42');
  });

  it('lässt einen Kalender ohne eigenen Link, wie er ist', () => {
    const text = feed('20261201T000000Z', 'X-WR-CALNAME:Studium');
    expect(feedText(text, URL)).toBe(text);
    expect(() => feedText('<html>Anmelden</html>', URL)).toThrow('Das ist keine Kalenderdatei.');
  });
});

describe('sameCalendar', () => {
  it('übergeht Zeitstempel des Abrufs', () => {
    const before = feed('20261201T000000Z');
    expect(sameCalendar(before, feed('20261202T000000Z'))).toBe(true);
    expect(sameCalendar(before, before.replace('Pilzkunde', 'Bodenkunde'))).toBe(false);
  });

  const event = (uid: string, ...lines: string[]) =>
    ['BEGIN:VEVENT', `UID:${uid}`, ...lines, 'END:VEVENT'].join('\r\n');
  const calendar = (...events: string[]) =>
    ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR', ''].join('\r\n');
  const monday = ['DTSTART:20270104T180000Z', 'SUMMARY:Pilzkunde'];
  const tuesday = ['DTSTART:20270105T180000Z', 'SUMMARY:Bodenkunde'];

  it('übergeht Kennungen und Reihenfolge, die der Anbieter bei jedem Abruf neu vergibt', () => {
    const before = calendar(event('a', ...monday), event('b', ...tuesday));
    // Lange Kennungen bricht das Format auf mehrere Zeilen um.
    const long = `${'c'.repeat(70)}\r\n ${'d'.repeat(70)}`;
    expect(sameCalendar(before, calendar(event(long, ...monday), event('e', ...tuesday)))).toBe(
      true,
    );
    expect(sameCalendar(before, calendar(event('f', ...tuesday), event('g', ...monday)))).toBe(
      true,
    );
  });

  it('erkennt neue, geänderte und gelöschte Termine trotz neuer Kennungen', () => {
    const before = calendar(event('a', ...monday), event('b', ...tuesday));
    for (const after of [
      calendar(event('c', ...monday), event('d', ...tuesday), event('e', ...tuesday)),
      calendar(event('c', ...monday), event('d', ...tuesday, 'LOCATION:Aula')),
      calendar(event('c', ...monday)),
    ]) {
      expect(sameCalendar(before, after)).toBe(false);
    }
  });

  it('achtet darauf, zu welcher Serie ein verlegter Tag gehört', () => {
    const series = ['DTSTART:20270104T180000Z', 'RRULE:FREQ=WEEKLY;COUNT=3'];
    const moved = ['RECURRENCE-ID:20270111T180000Z', 'DTSTART:20270112T180000Z'];
    const withMoved = (a: string, b: string, owner: string) =>
      calendar(
        event(a, ...series, 'SUMMARY:Pilzkunde'),
        event(b, ...series, 'SUMMARY:Bodenkunde'),
        event(owner, ...moved),
      );
    const before = withMoved('a', 'b', 'a');
    expect(sameCalendar(before, withMoved('c', 'd', 'c'))).toBe(true);
    expect(sameCalendar(before, withMoved('a', 'b', 'b'))).toBe(false);
  });
});
