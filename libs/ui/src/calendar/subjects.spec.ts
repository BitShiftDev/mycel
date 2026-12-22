import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MemoryVaultAdapter, MetadataCache, Vault, VaultConfig, Workbench } from '@mycel/api-v2';
import type { SubjectText } from '@mycel/core/calendar';
import type { CalendarDate } from '@mycel/core/lessons';
import { extractMetadata } from '@mycel/markdown';
import { localDay } from '../folder-page/folder-content';
import { VaultSession } from '../session/vault-session';
import type { AgendaEntry } from './calendar-content';
import { mergeEntries } from './calendar-notes';
import { shortPlace, whenAndWhere } from './date-text';
import {
  storedAssignments,
  storedRules,
  withAssignments,
  withRenamedPath,
} from './subject-assignments';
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

const text = (title: string, more: Partial<SubjectText> = {}): SubjectText => ({
  title,
  description: '',
  location: '',
  categories: [],
  calendar: 'Kalender/Studium.ics',
  ...more,
});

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
  const rules = () => storedRules(config.pluginOptions('calendar'));
  /** Wählt oder tippt im `index`-ten Feld, das so heißt. */
  const fill = (label: string, value: string, index = 0) => {
    const fields = document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      `.mycel-subject-form [aria-label='${label}']`,
    );
    const field = fields[index]!;
    field.value = value;
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input'));
    return fixture.whenStable();
  };
  const hints = () =>
    [...document.querySelectorAll('.mycel-subject-form fieldset small')].map((el) =>
      el.textContent.trim(),
    );
  return { subjects, fixture, labels, select, button, stored, rules, fill, hints };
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

    subjects.ask(text('Zahnarzt'));
    await vi.waitFor(() =>
      expect(labels()).toEqual([expect.stringMatching(/^Zahnarzt 1 Termin, nächster am /)]),
    );
    expect(select().value).toBe('');
    select().value = 'Uni/Bodenkunde';
    select().dispatchEvent(new Event('change'));
    button('Speichern').click();
    await vi.waitFor(() =>
      expect(stored()).toEqual([{ title: 'Zahnarzt', folder: 'Uni/Bodenkunde' }]),
    );
    expect(subjects.placeOf(text('Zahnarzt Klausur'))).toEqual({
      folder: 'Uni/Bodenkunde',
      kind: 'exam',
    });
  });

  it('fragt nach einem neuen Kalender auch ohne ähnlichen Ordner und nimmt eigene Regeln an', async () => {
    const lab = 'CATEGORIES:Moor';
    const { subjects, fixture, labels, select, button, stored, rules, fill, hints } = await setup(
      'mycel',
      {
        ...FILES,
        'Kalender/Campus.ics': calendar(
          event(3, 'BIO-204: Week 1, Spores', 'LOCATION:Hall 3'),
          event(10, 'BIO-204: Week 2, Caps'),
          event(20, 'BIO-204 Quiz'),
          event(4, 'Hausaufgabe 3 ist fällig', lab),
        ),
      },
    );
    subjects.askAboutNew(['Kalender/Campus.ics']);
    await vi.waitFor(() => expect(labels()).toHaveLength(4));
    expect(labels()[0]).toMatch(/^BIO-204: Week 1, Spores 1 Termin, nächster am /);

    button('Regel hinzufügen').click();
    await fixture.whenStable();
    expect((button('Speichern') as HTMLButtonElement).disabled).toBe(true);
    await fill('Gesuchter Text', 'bio-204');
    expect(hints()).toEqual([
      'Passt auf 3 Termine, etwa „BIO-204: Week 1, Spores“. Wähle einen Ordner oder eine Art.',
    ]);
    await fill('Ordner', 'Uni/Pilzkunde und Moose');
    // Die Zeilen bleiben stehen und zeigen, was die Regel für sie bedeutet.
    expect(labels()).toHaveLength(4);
    expect(select().value).toBe('');
    expect(select().selectedOptions[0]?.textContent).toBe('Laut Regel: Pilzkunde und Moose');
    button('Regel hinzufügen').click();
    await fixture.whenStable();
    await fill('Gesuchter Text', 'Quiz', 1);
    await fill('Art', 'exam', 1);
    button('Regel hinzufügen').click();
    await fixture.whenStable();
    await fill('Bedingung', 'anywhere', 2);
    await fill('Gesuchter Text', 'moor', 2);
    await fill('Ordner', 'Uni/Bodenkunde', 2);
    await fill('Art', 'submission', 2);
    button('Speichern').click();
    await vi.waitFor(() => expect(rules()).toHaveLength(3));
    const from = { calendar: 'Kalender/Campus.ics' };
    expect(rules()).toEqual([
      { ...from, where: 'title', text: 'bio-204', folder: 'Uni/Pilzkunde und Moose' },
      { ...from, where: 'title', text: 'Quiz', kind: 'exam' },
      { ...from, where: 'anywhere', text: 'moor', folder: 'Uni/Bodenkunde', kind: 'submission' },
    ]);
    expect(stored()).toEqual([]);

    const dates = await subjects.dates();
    const days = (list: readonly CalendarDate[] = []) => list.map((date) => date.day);
    const mushrooms = dates.get('Uni/Pilzkunde und Moose');
    expect(days(mushrooms?.lessons)).toEqual([day(3), day(10)]);
    expect(days(mushrooms?.exams)).toEqual([day(20)]);
    expect(days(dates.get('Uni/Bodenkunde')?.submissions)).toEqual([day(4)]);
  });

  it('ändert später Ordner und Art eines Titels und hebt beides wieder auf', async () => {
    const { subjects, fixture, labels, button, stored, fill } = await setup();
    const change = async (folder: string, kind: string) => {
      subjects.asked.set({ scope: 'all', calendar: null });
      await vi.waitFor(() => expect(labels().length).toBeGreaterThan(2));
      const label = [...document.querySelectorAll<HTMLLabelElement>('li > label')].find((el) =>
        el.textContent.trim().startsWith('Bodenkunde Exkursion'),
      )!;
      const select = document.getElementById(label.htmlFor) as HTMLSelectElement;
      select.value = folder;
      select.dispatchEvent(new Event('change'));
      await fill('Art von „Bodenkunde Exkursion“', kind);
      button('Speichern').click();
      await vi.waitFor(() => expect(labels()).toEqual([]));
      await fixture.whenStable();
    };
    const own = () => stored().find(({ title }) => title === 'Bodenkunde Exkursion');
    await change('Uni/Bodenkunde', 'other');
    expect(own()).toEqual({
      title: 'Bodenkunde Exkursion',
      folder: 'Uni/Bodenkunde',
      kind: 'other',
    });
    expect(subjects.placeOf(text('Bodenkunde Exkursion'))?.kind).toBe('other');
    await change('', '');
    expect(own()).toBeUndefined();
    expect(subjects.placeOf(text('Bodenkunde Exkursion'))).toBeNull();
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
  expect(withAssignments(after, [{ title: 'Moose & Flechten' }])).toEqual([before[1]]);
  expect(storedAssignments({ subjects: [{ title: 3 }, null, { title: 'x' }, ...before] })).toEqual(
    before,
  );

  const rule = { calendar: 'Kalender/Uni.ics', where: 'every', text: '', folder: 'Uni/Moose' };
  const options = { subjects: after, rules: [rule, { where: 'neu', text: 'x', folder: 'x' }] };
  expect(withRenamedPath(options, 'Uni/Moose', 'Moose')).toEqual({
    subjects: [after[0], { ...after[1], folder: 'Moose' }],
    rules: [{ ...rule, folder: 'Moose' }],
  });
  expect(withRenamedPath(options, 'Kalender/Uni.ics', 'Kalender/FH.ics')).toEqual({
    rules: [{ ...rule, calendar: 'Kalender/FH.ics' }],
  });
  expect(withRenamedPath(options, 'Uni', 'Studium')).toEqual({});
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
  const merged = mergeEntries(notes, calendars, ({ occurrence }) =>
    occurrence.title === 'Pilzkunde' ? { folder: 'Uni/Pilzkunde', kind: 'lesson' } : null,
  );
  expect(merged.map(({ id }) => id)).toEqual(['nur Notiz', 'Klausur', 'Pilzkunde', 'Zahnarzt']);
  expect(merged[2]?.subject).toEqual({
    folder: 'Uni/Pilzkunde',
    kind: 'lesson',
    lessonNotes: 'Mitschrift.md',
  });
  expect(merged[3]?.subject).toBeUndefined();
});
