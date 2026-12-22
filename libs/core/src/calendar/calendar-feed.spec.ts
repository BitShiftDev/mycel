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
});
