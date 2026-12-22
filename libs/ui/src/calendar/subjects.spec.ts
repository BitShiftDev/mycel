import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MemoryVaultAdapter, MetadataCache, Vault, VaultConfig, Workbench } from '@mycel/api-v2';
import type { CalendarDate } from '@mycel/core/lessons';
import { extractMetadata } from '@mycel/markdown';
import { localDay } from '../folder-page/folder-content';
import { VaultSession } from '../session/vault-session';
import type { AgendaEntry } from './calendar-content';
import { mergeEntries } from './calendar-notes';
import { shortPlace, whenAndWhere } from './date-text';
import { storedAssignments, withAssignments, withRenamedFolder } from './subject-assignments';
import { SubjectCalendar } from './subject-calendar';
import { SubjectForm } from './subject-form';

const PLACE = String.raw`Haus A\, Waldweg 3\, 12345 Moosbach\, A/1.02`;

function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return localDay(date);
}

function event(offset: number, title: string, ...lines: string[]): string {
  const date = day(offset).replaceAll('-', '');
  return [
    'BEGIN:VEVENT',
    `UID:${title}-${offset}`,
    `DTSTART:${date}T180000`,
    `DTEND:${date}T211500`,
    `SUMMARY:${title}`,
    ...lines,
    'END:VEVENT',
  ].join('\r\n');
}

const calendar = (...events: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR', ''].join('\r\n');

const FILES = {
  'Kalender/Studium.ics': calendar(
    event(-60, 'Bodenkunde'),
    event(1, 'Zahnarzt'),
    event(2, 'Pilzkunde & Moose', `LOCATION:${PLACE}`),
    event(9, 'Pilzkunde & Moose'),
    event(9, 'Pilzkunde & Moose', 'STATUS:CANCELLED', 'UID:abgesagt'),
    event(30, 'Pilzkunde & Moose Klausur', String.raw`DESCRIPTION:Dr. Morchel\nPrüfung`),
    event(40, 'Bodenkunde Exkursion'),
  ),
  'Uni/Pilzkunde und Moose/Skripte/Leitfaden.pdf': '',
  'Uni/Bodenkunde/Skripte/Karte.pdf': '',
  // Bilder zum Fach liegen oft in einem Ordner, der genauso heißt.
  'Bilder/Pilzkunde und Moose/hut.png': '',
};

async function setup(design = 'mycel', files: Record<string, string> = FILES) {
  const adapter = new MemoryVaultAdapter({
    ...files,
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: design }),
  });
  const vault = new Vault(adapter, { name: 'Test' });
  await vault.load();
  const config = new VaultConfig(adapter);
  await config.load();
  const workbench = new Workbench({
    document,
    vault: adapter,
    config,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  await workbench.appearance.start();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  const session = {
    vault: signal(vault),
    workbench: signal(workbench),
    metadataCache: signal(metadataCache),
    treeVersion: signal(0),
  };
  TestBed.configureTestingModule({ providers: [{ provide: VaultSession, useValue: session }] });
  const subjects = TestBed.inject(SubjectCalendar);
  const fixture = TestBed.createComponent(SubjectForm);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  const labels = () =>
    [...document.querySelectorAll('.mycel-subject-form label')].map((el) =>
      el.textContent.replace(/\s+/g, ' ').trim(),
    );
  const select = () => document.querySelector<HTMLSelectElement>('.mycel-subject-form select')!;
  const button = (label: string) =>
    [...document.querySelectorAll<HTMLElement>('.mycel-subject-form button')].find(
      (el) => el.textContent.trim() === label,
    )!;
  const stored = () => storedAssignments(config.pluginOptions('calendar'));
  return { subjects, fixture, labels, select, button, stored };
}

describe('Fächer im Kalender', () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
  });

  it('fragt nur nach kommenden Fächern, die wie ein Ordner heißen, und merkt sich die Antwort', async () => {
    const { subjects, labels, select, button, stored } = await setup();
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    expect(labels()[0]).toMatch(/^Pilzkunde & Moose 2 Vorlesungen, Klausur am /);
    expect(select().value).toBe('Uni/Pilzkunde und Moose');
    expect((await subjects.dates()).size).toBe(0);

    button('Zuordnen').click();
    await vi.waitFor(() => expect(labels()).toEqual([]));
    expect(stored()).toEqual([{ title: 'Pilzkunde & Moose', folder: 'Uni/Pilzkunde und Moose' }]);
    const dates = (await subjects.dates()).get('Uni/Pilzkunde und Moose')!;
    expect(dates.lessons.map((date) => date.day)).toEqual([day(2), day(9)]);
    expect(dates.exams.map((date) => date.day)).toEqual([day(30)]);
    expect(dates.hasStart).toBe(true);
  });

  it('lässt sich vertagen und aus einem Termin wieder öffnen', async () => {
    const { subjects, labels, select, button, stored } = await setup();
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    button('Später').click();
    await vi.waitFor(() => expect(labels()).toEqual([]));
    expect(stored()).toEqual([]);

    subjects.ask({ title: 'Zahnarzt', description: '' });
    await vi.waitFor(() => expect(labels()).toEqual(['Zahnarzt 1 Vorlesung']));
    expect(select().value).toBe('');
    select().value = 'Uni/Bodenkunde';
    select().dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect((button('Zuordnen') as HTMLButtonElement).disabled).toBe(false));
    button('Zuordnen').click();
    await vi.waitFor(() =>
      expect(stored()).toEqual([{ title: 'Zahnarzt', folder: 'Uni/Bodenkunde' }]),
    );
    expect(subjects.placeOf({ title: 'Zahnarzt Klausur', description: '' })).toEqual({
      folder: 'Uni/Bodenkunde',
      kind: 'exam',
    });
  });

  it('fragt in der klassischen Oberfläche nicht, dort gibt es „Heute“ nicht', async () => {
    const { fixture, labels } = await setup('classic');
    await new Promise((resolve) => setTimeout(resolve, 50));
    await fixture.whenStable();
    expect(labels()).toEqual([]);
  });
});

it('hält je Fach nur die letzte Zuordnung und zieht umbenannte Ordner nach', () => {
  const before = [
    { title: 'Moose & Flechten', folder: 'Alt' },
    { title: 'Zahnarzt', folder: null },
  ];
  const after = withAssignments(before, [{ title: 'Moose und Flechten', folder: 'Uni/Moose' }]);
  expect(after).toEqual([
    { title: 'Zahnarzt', folder: null },
    { title: 'Moose und Flechten', folder: 'Uni/Moose' },
  ]);
  expect(withRenamedFolder(after, 'Uni/Moose', 'Moose')?.[1]?.folder).toBe('Moose');
  expect(withRenamedFolder(after, 'Uni', 'Studium')).toBeNull();
  expect(storedAssignments({ subjects: [{ title: 3 }, null, ...before] })).toEqual(before);
});

it('nennt Uhrzeit und Raum ohne Anschrift', () => {
  expect(shortPlace('Haus A, Waldweg 3, 12345 Moosbach, A/1.02')).toBe('A/1.02');
  expect(shortPlace('Haus A, Waldweg 3, 12345 Moosbach')).toBe('Haus A, Waldweg 3, 12345 Moosbach');
  expect(shortPlace('Webinar')).toBe('Webinar');
  const start = new Date(2026, 11, 8, 18).getTime();
  const date: CalendarDate = {
    day: '2026-12-08',
    start,
    end: start + 11_700_000,
    allDay: false,
    location: 'Webinar',
  };
  expect(whenAndWhere(date)).toBe('18:00–21:15, Webinar');
  expect(whenAndWhere({ ...date, allDay: true, location: '' })).toBe('');
  expect(whenAndWhere(null)).toBe('');
});

it('zeigt eine Vorlesung aus Kalender und Notizen einmal, mit dem Weg zur Mitschrift', () => {
  const entry = (id: string, startDay: string, more: Partial<AgendaEntry> = {}) =>
    ({ id, calendar: null, occurrence: { startDay, title: id }, ...more }) as AgendaEntry;
  const lesson = { kind: 'lesson', folder: 'Uni/Pilzkunde', lessonNotes: 'Mitschrift.md' } as const;
  const notes = [
    entry('doppelt', '2026-12-08', { note: lesson }),
    entry('nur Notiz', '2026-12-15', { note: lesson }),
    entry('Klausur', '2026-12-08', { note: { ...lesson, kind: 'exam', lessonNotes: null } }),
  ];
  const calendars = [entry('Pilzkunde', '2026-12-08'), entry('Zahnarzt', '2026-12-15')];
  const merged = mergeEntries(notes, calendars, ({ title }) =>
    title === 'Pilzkunde' ? { folder: 'Uni/Pilzkunde', kind: 'lesson' } : null,
  );
  expect(merged.map(({ id }) => id)).toEqual(['nur Notiz', 'Klausur', 'Pilzkunde', 'Zahnarzt']);
  expect(merged[2]?.subject).toEqual({ folder: 'Uni/Pilzkunde', lessonNotes: 'Mitschrift.md' });
  expect(merged[3]?.subject).toBeUndefined();
});
