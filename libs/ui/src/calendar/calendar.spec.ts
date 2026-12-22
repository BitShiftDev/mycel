import { EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  CALENDAR_VIEW_TYPE,
  DisposableGroup,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import type { CalendarOccurrence } from '@mycel/core/calendar';
import { extractMetadata } from '@mycel/markdown';
import { localDay } from '../folder-page/folder-content';
import { VaultSession } from '../session/vault-session';
import { CalendarActions } from './calendar-actions';
import { agendaMonths, calendarColors, fullTimeText, timeText } from './calendar-content';
import { calendarPlugin, OPEN_CALENDAR_COMMAND } from './calendar-plugin';

function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return localDay(date);
}

const compact = (date: string) => date.replaceAll('-', '');

function event(uid: string, date: string, title: string, ...lines: string[]): string {
  const start = compact(date);
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTART:${start}T180000`,
    `DTEND:${start}T211500`,
    `SUMMARY:${title}`,
    ...lines,
    'END:VEVENT',
  ].join('\r\n');
}

function calendar(...parts: string[]): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', ...parts, 'END:VCALENDAR', ''].join('\r\n');
}

async function setup(files: Record<string, string>, design = 'mycel') {
  const adapter = new MemoryVaultAdapter({
    ...files,
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: design }),
  });
  const vault = new Vault(adapter, { name: 'Test' });
  await vault.load();
  const config = new VaultConfig(adapter);
  await config.load();
  const ribbonEl = document.createElement('div');
  const workbench = new Workbench({
    document,
    vault: adapter,
    config,
    ribbonEl,
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  await workbench.appearance.start();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  workspace.setTrailsEnabled(design === 'mycel');

  const treeVersion = signal(0);
  vault.on((change) => change.type !== 'modify' && treeVersion.update((count) => count + 1));
  const session = {
    vault: signal(vault),
    workspace: signal(workspace),
    workbench: signal(workbench),
    treeVersion,
  };
  TestBed.configureTestingModule({ providers: [{ provide: VaultSession, useValue: session }] });
  calendarPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: TestBed.inject(EnvironmentInjector),
    disposables: new DisposableGroup(),
  });
  await calendarPlugin.onLayoutReady?.(workspace);

  const open = async () => {
    workbench.commands.execute(OPEN_CALENDAR_COMMAND);
    await vi.waitFor(() => expect(workspace.getLeavesOfType(CALENDAR_VIEW_TYPE)).toHaveLength(1));
    const [leaf] = workspace.getLeavesOfType(CALENDAR_VIEW_TYPE);
    document.body.append(leaf!.containerEl);
    await vi.waitFor(() =>
      expect(
        document.querySelector('.mycel-calendar-start, .mycel-calendar-sources'),
      ).not.toBeNull(),
    );
  };
  const texts = (selector: string) =>
    [...document.querySelectorAll(selector)].map((el) =>
      el.textContent.replace(/\s+/g, ' ').trim(),
    );
  const button = (label: string) =>
    [...document.body.querySelectorAll<HTMLElement>('button')].find(
      (el) => el.textContent.replace(/\s+/g, ' ').trim() === label,
    )!;
  const add = (...sources: File[]) =>
    TestBed.inject(CalendarActions).import({ files: sources, folders: 0 });
  const paths = () => vault.files().map(({ path }) => path);
  return { vault, workspace, config, ribbonEl, open, texts, button, add, paths };
}

const TITLES = '.mycel-calendar-title';

describe('Kalender', () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
  });

  it('importiert eine Datei, zeigt ihre Termine und nimmt den Import zurück', async () => {
    const { vault, open, texts, button, add, paths } = await setup({ 'Notiz.md': '' });
    await open();
    expect(texts('.mycel-calendar-start strong')).toEqual(['Noch kein Kalender']);

    const text = calendar(
      'X-WR-CALNAME:Mein: Studium',
      event('a', day(0), 'Pilzkunde', 'LOCATION:Raum 3', 'DESCRIPTION:Mit https://example.org/x'),
      event('b', day(1), 'Bodenkunde', 'STATUS:CANCELLED'),
    );
    await add(new File([text], 'basic.ics'));
    expect(paths()).toContain('Kalender/Mein- Studium.ics');
    expect(await vault.read(vault.getFile('Kalender/Mein- Studium.ics')!)).toBe(text);
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Pilzkunde', 'Bodenkunde']));
    expect(texts('.mycel-calendar-time')).toEqual(['18:00–21:15', '18:00–21:15']);
    expect(texts('.mycel-calendar-day h3 small')).toEqual(['Heute', 'Morgen']);
    expect(texts('.is-cancelled small')).toEqual(['Abgesagt']);
    expect(document.body.textContent).toContain('„Mein- Studium“ importiert: 2 Termine.');

    document.querySelector<HTMLElement>('.mycel-calendar-entry')!.click();
    await vi.waitFor(() => expect(texts('.mycel-calendar-details')).toHaveLength(1));
    expect(texts('.mycel-calendar-details')[0]).toContain('Kalender „Mein- Studium“');
    expect(
      document.querySelector<HTMLAnchorElement>('.mycel-calendar-details a')!.getAttribute('href'),
    ).toBe('https://example.org/x');

    button('Rückgängig').click();
    await vi.waitFor(() => expect(paths()).toEqual(['Notiz.md']));
    await vi.waitFor(() => expect(texts('.mycel-calendar-start')).toHaveLength(1));
  });

  it('verdoppelt beim zweiten Import nichts und meldet, was sich geändert hat', async () => {
    const { open, texts, add, paths } = await setup({
      '03 Kalender/Uni.ics': calendar(event('a', day(1), 'Alt'), event('b', day(2), 'Bleibt')),
    });
    await open();
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Alt', 'Bleibt']));
    const update = calendar(event('a', day(1), 'Neu'), event('c', day(3), 'Dazu'));
    await add(new File([update], 'anderer Name.ics'));
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Neu', 'Bleibt', 'Dazu']));
    expect(document.body.textContent).toContain(
      '„Uni“ aktualisiert: 1 neuer Termin, 1 geänderter.',
    );
    await add(new File([update], 'anderer Name.ics'));
    expect(document.body.textContent).toContain('„Uni“ ist schon auf diesem Stand.');

    // Gleicher Name wie beim zweiten Herunterladen, aber nur neue Termine.
    await add(new File([calendar(event('d', day(4), 'Später'))], 'Uni (1).ics'));
    await vi.waitFor(() => expect(texts(TITLES)).toHaveLength(4));
    expect(paths()).toEqual(['03 Kalender/Uni.ics']);
  });

  it('sagt, warum eine Datei nicht geht, und übernimmt die übrigen', async () => {
    const { add, paths, open, texts } = await setup({ 'Kalender/Kaputt.ics': 'nichts' });
    await add(
      new File(['<html>'], 'Anmeldung.ics'),
      new File([calendar()], 'Leer.ics'),
      new File([calendar(event('a', day(5), 'Gut'))], 'Gut.ics'),
    );
    expect(paths().sort()).toEqual(['Kalender/Gut.ics', 'Kalender/Kaputt.ics']);
    expect(document.body.textContent).toContain('Das ist keine Kalenderdatei.');
    expect(document.body.textContent).toContain('Darin stehen keine Termine.');
    await open();
    expect(texts('.mycel-calendar-problem')).toEqual([
      '„Kaputt.ics“ lässt sich nicht lesen. Das ist keine Kalenderdatei.',
    ]);
  });

  it('blendet Kalender aus, merkt sich das und zeigt auf Wunsch mehr', async () => {
    const { open, texts, button, config } = await setup({
      'Kalender/A.ics': calendar(event('a', day(3), 'Bald'), event('b', day(-10), 'Vorbei')),
      'Kalender/B.ics': calendar(event('c', day(120), 'Fern')),
    });
    await open();
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Bald']));
    button('Weitere Termine anzeigen').click();
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Bald', 'Fern']));
    button('Frühere Termine anzeigen').click();
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Vorbei', 'Bald', 'Fern']));

    button('A').click();
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Fern']));
    expect(button('A').getAttribute('aria-pressed')).toBe('false');
    expect(config.pluginOptions('calendar')).toEqual({ hidden: ['Kalender/A.ics'] });
    button('B').click();
    await vi.waitFor(() => expect(texts('.mycel-calendar-empty')).toHaveLength(1));
  });

  it('folgt Änderungen an der Datei', async () => {
    const { vault, open, texts } = await setup({
      'Kalender/A.ics': calendar(event('a', day(3), 'Vorher')),
    });
    await open();
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Vorher']));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await vault.modify(
      vault.getFile('Kalender/A.ics')!,
      calendar(event('a', day(3), 'Nachher, etwas länger')),
    );
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Nachher, etwas länger']));
  });

  it('öffnet klassisch einen einzigen Tab, auch über den Knopf in der Leiste', async () => {
    const { open, ribbonEl, workspace } = await setup({}, 'classic');
    await open();
    ribbonEl.querySelector<HTMLElement>('.mycel-ribbon-calendar')!.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(workspace.getLeavesOfType(CALENDAR_VIEW_TYPE)).toHaveLength(1);
  });
});

describe('Darstellung der Termine', () => {
  const occurrence = (start: string, end: string, allDay = false): CalendarOccurrence => ({
    key: start,
    uid: start,
    title: start,
    location: '',
    description: '',
    links: [],
    cancelled: false,
    recurring: false,
    allDay,
    startDay: start.slice(0, 10),
    endDay: end.slice(0, 10),
    start: new Date(start).getTime(),
    end: new Date(end).getTime(),
  });

  it('nennt die Zeit passend zum Tag', () => {
    const evening = occurrence('2026-12-23T18:00', '2026-12-23T21:15');
    const night = occurrence('2026-12-23T22:00', '2026-12-24T02:00');
    const trip = occurrence('2026-12-23T08:00', '2026-12-27T20:00');
    const holiday = occurrence('2026-12-24T00:00', '2026-12-26T23:59', true);
    expect(timeText(evening, '2026-12-23')).toBe('18:00–21:15');
    expect(timeText(night, '2026-12-23')).toBe('22:00–02:00');
    expect(timeText(night, '2026-12-24')).toBe('bis 02:00');
    expect(timeText(trip, '2026-12-23')).toBe('08:00 bis 27. Dez.');
    expect(timeText(trip, '2026-12-25')).toBe('bis 27. Dez.');
    expect(timeText(holiday, '2026-12-24')).toBe('bis 26. Dez.');
    expect(timeText(holiday, '2026-12-26')).toBe('ganztägig');
    expect(fullTimeText(evening)).toBe('Mi., 23. Dez. 2026, 18:00–21:15');
    expect(fullTimeText(holiday)).toBe('Do., 24. Dez. 2026 bis Sa., 26. Dez. 2026');
  });

  it('stellt Laufendes an den ersten Tag und Ganztägiges nach oben', () => {
    const entries = [
      occurrence('2026-12-23T18:00', '2026-12-23T21:15'),
      occurrence('2026-12-23T00:00', '2026-12-23T23:59', true),
      occurrence('2026-12-01T00:00', '2027-01-06T23:59', true),
      occurrence('2027-01-02T10:00', '2027-01-02T11:00'),
    ].map((each) => ({ id: each.key, calendar: 'A', color: '', occurrence: each }));
    const months = agendaMonths(entries, '2026-12-22').map(({ title, days }) => [
      title,
      ...days.map(({ day: date, entries: list }) => [date, ...list.map(({ id }) => id)]),
    ]);
    expect(months).toEqual([
      [
        'Dezember 2026',
        ['2026-12-22', '2026-12-01T00:00'],
        ['2026-12-23', '2026-12-23T00:00', '2026-12-23T18:00'],
      ],
      ['Januar 2027', ['2027-01-02', '2027-01-02T10:00']],
    ]);
  });

  it('gibt jedem Kalender eine eigene Farbe, solange es genug gibt', () => {
    const files = Array.from({ length: 10 }, (_, index) => ({ path: `Kalender/${index}.ics` }));
    const colors = calendarColors(files);
    expect(new Set([...colors.values()].slice(0, 8)).size).toBe(8);
    expect(calendarColors(files.slice(0, 1)).get(files[0]!.path)).toBe(colors.get(files[0]!.path));
    expect(colors.size).toBe(10);
  });
});
