import type { VaultFile } from '@mycel/core';
import type { AgendaEntry } from './calendar-content';
import {
  addDays,
  hoursOf,
  limitBars,
  monthWeeks,
  placeBars,
  placeBlocks,
  weekDays,
  weekName,
  weekNumber,
} from './calendar-grid';

function entry(id: string, start: string, end: string, allDay = false): AgendaEntry {
  const [from, to] = [new Date(start), new Date(end)];
  return {
    id,
    calendar: { path: 'A.ics' } as VaultFile,
    isReadOnly: false,
    color: '',
    occurrence: {
      key: id,
      uid: id,
      title: id,
      location: '',
      description: '',
      categories: [],
      links: [],
      cancelled: false,
      recurring: false,
      recurrence: null,
      allDay,
      startDay: start.slice(0, 10),
      // Wie beim Lesen: Bis Mitternacht heißt bis zum Tag davor.
      endDay: end.endsWith('T00:00') ? addDays(end.slice(0, 10), -1) : end.slice(0, 10),
      start: from.getTime(),
      end: to.getTime(),
    },
  };
}

const WEEK = weekDays('2026-12-22');

describe('Raster für Woche und Monat', () => {
  it('beginnt Wochen am Montag und zählt sie nach ISO', () => {
    expect(WEEK).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
    expect(weekDays('2026-12-27')).toEqual(WEEK);
    expect(weekNumber('2026-12-22')).toBe(52);
    expect(weekNumber('2027-01-03')).toBe(53);
    expect(weekNumber('2027-01-04')).toBe(1);
    expect(weekNumber('2025-12-29')).toBe(1);
    expect(weekName('2026-12-22')).toBe('21.–27. Dezember 2026');
  });

  it('zeigt einen Monat in ganzen Wochen', () => {
    const december = monthWeeks('2026-12-22');
    expect(december.map(([monday]) => monday)).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ]);
    expect(monthWeeks('2027-02-10')).toHaveLength(4);
    expect(monthWeeks('2027-05-01')).toHaveLength(6);
  });

  it('legt mehrtägige Termine als Balken über die Woche hinaus', () => {
    const bars = placeBars(
      [
        entry('Abend', '2026-12-23T18:00', '2026-12-23T21:00'),
        entry('Nacht', '2026-12-26T22:00', '2026-12-27T02:00'),
        entry('Ferien', '2026-12-18T00:00', '2026-12-24T00:00', true),
        entry('Reise', '2026-12-25T10:00', '2027-01-02T10:00'),
        entry('Vorbei', '2026-12-20T22:00', '2026-12-21T02:00'),
        entry('Später', '2026-12-28T10:00', '2026-12-28T11:00'),
      ],
      WEEK,
    );
    expect(
      bars.map(({ entry: { id }, column, span, lane, startsBefore, endsAfter }) => [
        id,
        column,
        span,
        lane,
        startsBefore,
        endsAfter,
      ]),
    ).toEqual([
      ['Ferien', 0, 3, 0, true, false],
      ['Abend', 2, 1, 1, false, false],
      ['Reise', 4, 3, 0, false, true],
      // Bis in die Nacht gehört er zu seinem ersten Tag.
      ['Nacht', 5, 1, 1, false, false],
    ]);
  });

  it('kürzt volle Tage und zählt, was fehlt', () => {
    const busy = [1, 2, 3, 4].map((hour) =>
      entry(`${hour}`, `2026-12-22T0${hour}:00`, `2026-12-22T0${hour}:30`),
    );
    expect(limitBars(placeBars(busy, WEEK), 4)).toMatchObject({ more: [0, 0, 0, 0, 0, 0, 0] });
    const { shown, more } = limitBars(placeBars(busy, WEEK), 3);
    expect(shown.map(({ entry: { id } }) => id)).toEqual(['1', '2']);
    expect(more).toEqual([0, 2, 0, 0, 0, 0, 0]);
  });

  it('stellt gleichzeitige Termine nebeneinander', () => {
    const blocks = placeBlocks(
      [
        entry('A', '2026-12-22T09:00', '2026-12-22T12:00'),
        entry('B', '2026-12-22T10:00', '2026-12-22T11:00'),
        entry('C', '2026-12-22T11:00', '2026-12-22T12:30'),
        entry('D', '2026-12-22T12:30', '2026-12-22T12:30'),
        entry('Ganzer Tag', '2026-12-22T00:00', '2026-12-23T00:00', true),
      ],
      '2026-12-22',
    );
    expect(
      blocks.map(({ entry: { id }, from, to, column, columns }) => [id, from, to, column, columns]),
    ).toEqual([
      ['A', 540, 720, 0, 2],
      ['B', 600, 660, 1, 2],
      ['C', 660, 750, 1, 2],
      // Ohne Dauer bekommt er trotzdem Platz für seinen Titel.
      ['D', 750, 780, 0, 1],
    ]);
  });

  it('teilt Termine über Mitternacht auf beide Tage auf und erweitert die Stunden', () => {
    const night = [entry('Nacht', '2026-12-22T22:00', '2026-12-23T02:00')];
    const first = placeBlocks(night, '2026-12-22');
    const second = placeBlocks(night, '2026-12-23');
    expect(first).toMatchObject([{ from: 1320, to: 1440 }]);
    expect(second).toMatchObject([{ from: 0, to: 120 }]);
    expect(placeBlocks(night, '2026-12-24')).toEqual([]);
    expect(placeBlocks([entry('Kurz', '2026-12-22T23:50', '2026-12-23T00:00')], '2026-12-22'))
      // Am Rand rückt er nach oben, statt über den Tag hinauszuragen.
      .toMatchObject([{ from: 1410, to: 1440 }]);
    expect(hoursOf([])).toEqual({ from: 8, to: 20 });
    expect(hoursOf([...first, ...second])).toEqual({ from: 0, to: 24 });
  });
});
