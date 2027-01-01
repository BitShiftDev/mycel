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
import { HTTP_CHANNELS, SECRET_CHANNELS, WorkspaceLayout, type VaultFile } from '@mycel/core';
import type { CalendarOccurrence } from '@mycel/core/calendar';
import { extractMetadata } from '@mycel/markdown';
import { localDay } from '../folder-page/folder-content';
import { VAULT_BRIDGE, type VaultBridge } from '../session/vault-bridge';
import { VaultSession } from '../session/vault-session';
import { CalendarActions } from './calendar-actions';
import { agendaMonths, calendarColors, fullTimeText, timeText } from './calendar-content';
import { draftOn, draftProblem, newDraft, withMovedEnd } from './event-draft';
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

/** Ersatz für den Main-Prozess: ein Server mit Kalendern und ein Schlüsselbund. */
function fakeBridge(persistent = true) {
  const feeds = new Map<string, string | number>();
  const secrets = new Map<string, string>();
  const requests: string[] = [];
  const invoke = async (channel: string, ...args: unknown[]): Promise<unknown> => {
    if (channel === HTTP_CHANNELS.request) {
      const { url } = args[0] as { url: string };
      requests.push(url);
      const answer = feeds.get(url);
      if (answer === undefined) throw new Error(`net::ERR_INTERNET_DISCONNECTED ${url}`);
      const status = typeof answer === 'number' ? answer : 200;
      return { status, headers: {}, body: new TextEncoder().encode(String(answer)) };
    }
    if (channel === SECRET_CHANNELS.load) {
      const prefix = `${args[0] as string}|`;
      const own = [...secrets].filter(([key]) => key.startsWith(prefix));
      return {
        persistent,
        secrets: Object.fromEntries(own.map(([key, value]) => [key.slice(prefix.length), value])),
      };
    }
    const { vault, id, value } = args[0] as { vault: string; id: string; value: string | null };
    if (value === null) secrets.delete(`${vault}|${id}`);
    else if (persistent) secrets.set(`${vault}|${id}`, value);
    return undefined;
  };
  return { feeds, secrets, requests, bridge: { invoke } as unknown as VaultBridge };
}

async function setup(
  files: Record<string, string>,
  design = 'mycel',
  bridge: VaultBridge | null = null,
) {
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

  await metadataCache.initialize();
  const treeVersion = signal(0);
  const metadataVersion = signal(0);
  vault.on((change) => change.type !== 'modify' && treeVersion.update((count) => count + 1));
  metadataCache.on(() => metadataVersion.update((count) => count + 1));
  const info = { name: 'Test', root: '/test' };
  const session = {
    info: signal(info),
    vault: signal(vault),
    workspace: signal(workspace),
    workbench: signal(workbench),
    metadataCache: signal(metadataCache),
    treeVersion,
    metadataVersion,
    error: signal<string | null>(null),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: VaultSession, useValue: session },
      { provide: VAULT_BRIDGE, useValue: bridge },
    ],
  });
  const disposables = new DisposableGroup();
  calendarPlugin.load({
    info,
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: TestBed.inject(EnvironmentInjector),
    disposables,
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
  const subscribe = async (link: string) => {
    if (!document.querySelector('.mycel-calendar-link')) button('Kalender abonnieren').click();
    await vi.waitFor(() => expect(document.querySelector('.mycel-calendar-link')).not.toBeNull());
    const input = document.querySelector<HTMLInputElement>('.mycel-calendar-link input')!;
    await vi.waitFor(() => expect(document.activeElement).toBe(input));
    input.value = link;
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(submit().disabled).toBe(false));
    submit().click();
  };
  const submit = () =>
    document.querySelector<HTMLButtonElement>('.mycel-calendar-link [type=submit]')!;
  return {
    vault,
    workspace,
    config,
    ribbonEl,
    open,
    texts,
    button,
    add,
    paths,
    subscribe,
    disposables,
  };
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

  it('zeigt Termine aus Konfliktkopien nicht doppelt', async () => {
    const text = calendar(event('a', day(3), 'Bald'));
    const { open, texts } = await setup({
      'Kalender/A.ics': text,
      'Kalender/A (Konflikt, Handy, 2026-12-22).ics': text,
    });
    await open();
    await vi.waitFor(() => expect(texts(TITLES)).toEqual(['Bald']));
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

describe('Abonnierte Kalender', () => {
  const LINK = 'webcal://uni.example/ical?token=geheim';
  const URL = 'https://uni.example/ical?token=geheim';
  let setups: { disposables: DisposableGroup }[] = [];

  async function start(files: Record<string, string>, server = fakeBridge()) {
    const app = await setup(files, 'mycel', server.bridge);
    setups.push(app);
    await app.open();
    const menu = async (label: string) => {
      document.querySelector<HTMLElement>('.mycel-calendar-more')!.click();
      const item = [...document.querySelectorAll<HTMLElement>('.menu-item')].find((el) =>
        el.textContent.includes(label),
      );
      item!.click();
    };
    const read = (path: string) => app.vault.read(app.vault.getFile(path)!);
    return { ...app, ...server, menu, read };
  }

  afterEach(() => {
    for (const { disposables } of setups) disposables.dispose();
    setups = [];
    localStorage.clear();
    document.body.replaceChildren();
    document.body.className = '';
  });

  it('abonniert über webcal, hält den Link aus dem Vault heraus und aktualisiert', async () => {
    const app = await start({ 'Notiz.md': '' });
    app.feeds.set(
      URL,
      calendar('X-WR-CALNAME:Studium', `SOURCE:${URL}`, event('a', day(1), 'Pilzkunde')),
    );
    await app.subscribe(LINK);
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Pilzkunde']));
    await vi.waitFor(() => expect(app.texts('.mycel-calendar-link')).toEqual([]));
    expect(document.body.textContent).toContain('„Studium“ abonniert: 1 Termin.');
    expect(app.texts('.mycel-calendar-checked small')[0]).toMatch(/^Stand der Abos: heute, /);

    const [stored] = app.config.pluginOptions('calendar')['subscriptions'] as { path: string }[];
    expect(stored!.path).toBe('Kalender/Studium.ics');
    expect(JSON.stringify(app.config.pluginOptions('calendar'))).not.toContain('geheim');
    expect(await app.read('Kalender/Studium.ics')).not.toContain('geheim');
    expect([...app.secrets]).toEqual([[expect.stringMatching(/^kalender:\/test\|abo-/), URL]]);

    // Was in der Quelle fehlt, verschwindet auch hier.
    app.feeds.set(URL, calendar(event('b', day(2), 'Bodenkunde')));
    app.button('Jetzt aktualisieren').click();
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Bodenkunde']));
  });

  it('schreibt nichts, wenn sich nur Zeitstempel und Kennungen ändern', async () => {
    const app = await start({});
    const feed = (stamp: string, uid: string) =>
      calendar(event(uid, day(1), 'Gleich', `DTSTAMP:${stamp}`));
    app.feeds.set(URL, feed('20260101T000000Z', 'a'));
    await app.subscribe(LINK);
    await vi.waitFor(() => expect(app.paths()).toEqual(['Kalender/uni.example.ics']));
    const before = await app.read('Kalender/uni.example.ics');
    app.feeds.set(URL, feed('20260102T000000Z', 'b'));
    await vi.waitFor(() => expect(app.button('Jetzt aktualisieren')).toBeDefined());
    app.button('Jetzt aktualisieren').click();
    await vi.waitFor(() => expect(app.requests).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await app.read('Kalender/uni.example.ics')).toBe(before);
  });

  it('zeigt ohne Netz den letzten Stand und verrät den Link in keiner Meldung', async () => {
    const app = await start({});
    app.feeds.set(URL, calendar(event('a', day(1), 'Bleibt')));
    await app.subscribe(LINK);
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Bleibt']));
    app.feeds.delete(URL);
    app.button('Jetzt aktualisieren').click();
    await vi.waitFor(() => expect(app.texts('.mycel-calendar-problem')).toHaveLength(1));
    expect(app.texts('.mycel-calendar-problem')[0]).toMatch(
      /Keine Verbindung zu uni\.example\. Du siehst den Stand von heute, \d\d:\d\d\.$/,
    );
    expect(app.texts(TITLES)).toEqual(['Bleibt']);
    app.feeds.set(URL, 403);
    app.button('Jetzt aktualisieren').click();
    await vi.waitFor(() =>
      expect(app.texts('.mycel-calendar-problem')[0]).toContain('verweigert den Zugriff'),
    );
    expect(document.body.textContent).not.toContain('geheim');
  });

  it('nennt im Formular, warum ein Link nicht geht, und legt dann nichts an', async () => {
    const app = await start({});
    const problem = async (link: string, text: string) => {
      await app.subscribe(link);
      await vi.waitFor(() => expect(app.texts('.mycel-calendar-link [role=alert]')[0]).toBe(text));
    };
    await problem(
      'irgendwas',
      'Das ist kein vollständiger Link. Er beginnt mit webcal:// oder https://.',
    );
    app.feeds.set(URL, '<html>Anmelden</html>');
    await problem(LINK, 'uni.example liefert unter diesem Link keinen Kalender.');
    expect(app.paths()).toEqual([]);
    expect(app.secrets.size).toBe(0);
  });

  it('macht aus einem importierten Kalender ein Abo und nimmt das zurück', async () => {
    const imported = calendar(event('a', day(1), 'Alt'));
    const app = await start({ 'Kalender/Uni.ics': imported });
    app.feeds.set(URL, calendar(event('a', day(1), 'Neu')));
    await app.subscribe(LINK);
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Neu']));
    expect(app.paths()).toEqual(['Kalender/Uni.ics']);
    // Ein Import ginge beim nächsten Abruf verloren.
    await app.add(new File([imported], 'Uni.ics'));
    expect(document.body.textContent).toContain(
      '„Uni“ ist abonniert und bleibt von selbst aktuell',
    );
    app.button('Rückgängig').click();
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Alt']));
    expect(app.config.pluginOptions('calendar')['subscriptions']).toEqual([]);
    expect(app.secrets.size).toBe(0);
  });

  it('folgt einer Umbenennung und behält beim Beenden die Termine', async () => {
    const app = await start({});
    app.feeds.set(URL, calendar('X-WR-CALNAME:Studium', event('a', day(1), 'Pilzkunde')));
    await app.subscribe(LINK);
    await vi.waitFor(() => expect(app.paths()).toEqual(['Kalender/Studium.ics']));
    await vi.waitFor(() => expect(app.texts('.mycel-calendar-more')).toHaveLength(1));
    await app.vault.rename(app.vault.getFile('Kalender/Studium.ics')!, 'Kalender/FOM.ics');
    await vi.waitFor(() =>
      expect(app.config.pluginOptions('calendar')['subscriptions']).toMatchObject([
        { path: 'Kalender/FOM.ics' },
      ]),
    );
    await app.menu('Abo beenden');
    await vi.waitFor(() => expect(app.secrets.size).toBe(0));
    await vi.waitFor(() => expect(app.texts('.mycel-calendar-more')).toEqual([]));
    expect(app.paths()).toEqual(['Kalender/FOM.ics']);
    expect(app.texts(TITLES)).toEqual(['Pilzkunde']);
  });

  it('ruft beim Start ab, fragt nach einem fehlenden Link und räumt gelöschte Abos auf', async () => {
    const server = fakeBridge();
    server.feeds.set(URL, calendar(event('a', day(1), 'Frisch')));
    server.secrets.set('kalender:/test|abo-1', URL);
    server.secrets.set('kalender:/test|abo-3', 'https://uni.example/weg');
    const app = await start(
      {
        'Kalender/A.ics': calendar(event('a', day(1), 'Alt')),
        'Kalender/B.ics': calendar(event('b', day(2), 'Vom anderen Rechner')),
        '.mycel/calendar.json': JSON.stringify({
          subscriptions: [
            { id: 'abo-1', path: 'Kalender/A.ics' },
            { id: 'abo-2', path: 'Kalender/B.ics' },
            { id: 'abo-3', path: 'Kalender/Gelöscht.ics' },
            { id: 'KAPUTT', path: 1 },
          ],
        }),
      },
      server,
    );
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Frisch', 'Vom anderen Rechner']));
    expect(server.requests).toEqual([URL]);
    expect([...server.secrets.keys()]).toEqual(['kalender:/test|abo-1']);

    await vi.waitFor(() => expect(app.button('Link eintragen')).toBeDefined());
    app.button('Link eintragen').click();
    await vi.waitFor(() =>
      expect(app.texts('.mycel-calendar-link label')).toEqual(['Neuer Link für „B“']),
    );
    server.feeds.set('https://uni.example/b', calendar(event('c', day(3), 'Neues Semester')));
    await app.subscribe('https://uni.example/b');
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Frisch', 'Neues Semester']));
    expect(app.paths()).toEqual(['Kalender/A.ics', 'Kalender/B.ics']);
  });

  it('sagt ohne Schlüsselbund, dass der Link nur bis zum Beenden gilt', async () => {
    const app = await start({}, fakeBridge(false));
    app.feeds.set(URL, calendar(event('a', day(1), 'Eins')));
    await app.subscribe(LINK);
    await vi.waitFor(() => expect(document.body.textContent).toContain('Kein Schlüsselbund'));
    app.feeds.set(URL, calendar(event('a', day(1), 'Zwei')));
    await vi.waitFor(() => expect(app.button('Jetzt aktualisieren')).toBeDefined());
    app.button('Jetzt aktualisieren').click();
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Zwei']));
  });
});

describe('Eigene Termine', () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
  });

  async function start(files: Record<string, string>, bridge: VaultBridge | null = null) {
    const app = await setup(files, 'mycel', bridge);
    await app.open();
    const field = (label: string) =>
      [...document.querySelectorAll<HTMLElement>('.mycel-event-form label')]
        .find((el) => el.textContent.trim().startsWith(label))
        ?.querySelector<HTMLInputElement>('input, select, textarea') ??
      document.querySelector<HTMLInputElement>(`.mycel-event-form [aria-label='${label}']`)!;
    const fill = (label: string, value: string) => {
      const el = field(label);
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const form = async () => {
      await vi.waitFor(() => expect(document.querySelector('.mycel-event-form')).not.toBeNull());
    };
    const openEntry = async (index: number) => {
      document.querySelectorAll<HTMLElement>('.mycel-calendar-entry')[index]!.click();
      await vi.waitFor(() => expect(app.texts('.mycel-calendar-details')).toHaveLength(1));
    };
    const choose = (label: string) =>
      [...document.querySelectorAll<HTMLElement>('.menu-item')]
        .find((el) => el.textContent.includes(label))!
        .click();
    const read = (path: string) => app.vault.read(app.vault.getFile(path)!);
    return { ...app, field, fill, form, openEntry, choose, read };
  }

  it('trägt einen Termin ein, ändert und löscht ihn, alles mit Rückgängig', async () => {
    const app = await start({});
    app.button('Neuer Termin').click();
    await app.form();
    await vi.waitFor(() => expect(document.activeElement).toBe(app.field('Titel')));
    app.button('Speichern').click();
    await vi.waitFor(() =>
      expect(app.texts('.mycel-event-form [role=alert]')).toEqual(['Wie heißt der Termin?']),
    );
    app.fill('Titel', 'Zahnarzt');
    app.fill('Tag des Beginns', day(2));
    app.fill('Uhrzeit des Beginns', '08:30');
    app.fill('Ort', 'Praxis');
    app.button('Speichern').click();
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Zahnarzt']));
    // Das Ende ging mit dem Beginn mit.
    expect(app.texts('.mycel-calendar-time')).toEqual(['08:30–09:30']);
    expect(app.paths()).toEqual(['Kalender/Eigene Termine.ics']);
    expect(document.body.textContent).toContain('„Zahnarzt“ eingetragen.');

    await app.openEntry(0);
    app.button('Ändern').click();
    await app.form();
    expect(app.field('Ort').value).toBe('Praxis');
    app.fill('Titel', 'Zahnärztin');
    app.button('Speichern').click();
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Zahnärztin']));
    expect(app.texts('.mycel-event-form')).toEqual([]);

    await app.openEntry(0);
    app.button('Löschen').click();
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual([]));
    [...document.querySelectorAll<HTMLElement>('.notice')]
      .find((el) => el.textContent.includes('„Zahnärztin“ gelöscht.'))!
      .querySelector<HTMLElement>('button')!
      .click();
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Zahnärztin']));
  });

  it('fragt bei Serien, ob ein Tag oder alle gemeint sind', async () => {
    const app = await start({
      'Kalender/Eigene Termine.ics': calendar(
        event('a', day(1), 'Lerngruppe', 'RRULE:FREQ=WEEKLY;COUNT=3'),
      ),
    });
    await vi.waitFor(() => expect(app.texts(TITLES)).toHaveLength(3));
    await app.openEntry(1);
    app.button('Ändern').click();
    app.choose('Nur diesen Termin');
    await app.form();
    expect(app.texts('.mycel-event-form h2')).toEqual(['Termin ändern']);
    expect(app.texts('.mycel-event-form select')).toEqual([]);
    app.fill('Titel', 'Ausflug');
    app.button('Speichern').click();
    await vi.waitFor(() =>
      expect(app.texts(TITLES)).toEqual(['Lerngruppe', 'Ausflug', 'Lerngruppe']),
    );

    await app.openEntry(0);
    app.button('Ändern').click();
    app.choose('Ganze Serie');
    await app.form();
    expect(app.field('Wiederholen').value).toBe('keep');
    app.button('Abbrechen').click();
    await vi.waitFor(() => expect(app.texts('.mycel-event-form')).toEqual([]));

    await vi.waitFor(() => expect(app.button('Löschen')).toBeDefined());
    app.button('Löschen').click();
    app.choose('Nur diesen Termin');
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Ausflug', 'Lerngruppe']));
    await app.openEntry(0);
    app.button('Löschen').click();
    app.choose('Ganze Serie');
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual([]));
  });

  it('lässt Abos unberührt und zeigt einen neuen Termin auch in ferner Zukunft', async () => {
    const server = fakeBridge();
    const app = await start(
      {
        'Kalender/Eigene Termine.ics': calendar(event('a', day(1), 'Vom Server')),
        '.mycel/calendar.json': JSON.stringify({
          hidden: ['Kalender/Eigene Termine 1.ics'],
          subscriptions: [{ id: 'abo-1', path: 'Kalender/Eigene Termine.ics' }],
        }),
        'Kalender/Eigene Termine 1.ics': calendar(),
      },
      server.bridge,
    );
    const before = await app.read('Kalender/Eigene Termine.ics');
    await vi.waitFor(() => expect(app.texts(TITLES)).toEqual(['Vom Server']));
    await app.openEntry(0);
    expect(app.button('Ändern')).toBeUndefined();
    expect(app.texts('.mycel-calendar-details')[0]).toContain(
      'abonniert und deshalb nicht änderbar',
    );

    app.button('Neuer Termin').click();
    await app.form();
    app.fill('Titel', 'Bachelorarbeit abgeben');
    app.fill('Tag des Beginns', day(300));
    app.button('Speichern').click();
    await vi.waitFor(() => expect(app.texts(TITLES)).toContain('Bachelorarbeit abgeben'));
    expect(await app.read('Kalender/Eigene Termine.ics')).toBe(before);
    expect(await app.read('Kalender/Eigene Termine 1.ics')).toContain('Bachelorarbeit abgeben');
  });

  it('prüft Angaben und schiebt das Ende mit', () => {
    const draft = { ...newDraft(new Date('2026-12-22T22:20')), title: 'Nacht' };
    expect(draft).toMatchObject({
      startDay: '2026-12-22',
      startTime: '23:00',
      endDay: '2026-12-23',
      endTime: '00:00',
    });
    expect(draftProblem(draft)).toBe('');
    const evening = new Date('2026-12-22T23:20');
    expect(draftOn('2026-12-22', null, evening)).toMatchObject({
      startDay: '2026-12-22',
      startTime: '09:00',
    });
    expect(draftOn('2026-12-24', 23 * 60 + 30, evening)).toMatchObject({
      startTime: '23:30',
      endDay: '2026-12-25',
      endTime: '00:30',
    });
    expect(draftProblem({ ...draft, endDay: '2026-12-22' })).toContain('vor dem Beginn');
    expect(draftProblem({ ...draft, allDay: true, endDay: '2026-12-22' })).toBe('');
    expect(draftProblem({ ...draft, startTime: '' })).toContain('Uhrzeit');
    expect(draftProblem({ ...draft, repeat: 'weekly', until: '2026-12-01' })).toContain('Serie');
    expect(
      withMovedEnd(draft, { ...draft, startDay: '2026-12-30', startTime: '08:15' }),
    ).toMatchObject({ endDay: '2026-12-30', endTime: '09:15' });
  });
});

describe('Woche und Monat', () => {
  const CHIP_TITLES = '.mycel-calendar-chip-title';

  afterEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
  });

  const german = (date: string) => date.split('-').reverse().join('.');

  async function start(files: Record<string, string>, design = 'mycel') {
    const app = await setup(files, design);
    await app.open();
    const chip = (title: string) =>
      [...document.querySelectorAll<HTMLElement>('.mycel-calendar-chip')].find((el) =>
        el.textContent.includes(title),
      )!;
    const field = (label: string) =>
      document.querySelector<HTMLInputElement>(`.mycel-event-form [aria-label='${label}']`)!;
    const labelled = (label: string) =>
      document.querySelector<HTMLElement>(`.mycel-calendar [aria-label='${label}']`)!;
    return { ...app, chip, field, labelled };
  }

  it('wechselt die Ansicht, merkt sie sich und blättert', async () => {
    const app = await start({
      'Kalender/A.ics': calendar(event('a', day(0), 'Heute'), event('b', day(7), 'Nächste')),
    });
    expect(app.button('Liste').getAttribute('aria-pressed')).toBe('true');
    app.button('Woche').click();
    await vi.waitFor(() => expect(app.texts(CHIP_TITLES)).toEqual(['Heute']));
    expect(app.config.pluginOptions('calendar')).toEqual({ view: 'week' });
    expect(app.texts('.mycel-calendar-toolbar h2')[0]).toMatch(/ KW \d+$/);
    app.labelled('Nächste Woche').click();
    await vi.waitFor(() => expect(app.texts(CHIP_TITLES)).toEqual(['Nächste']));
    [...document.querySelectorAll<HTMLElement>('.mycel-calendar-toolbar button')]
      .find((el) => el.textContent.trim() === 'Heute')!
      .click();
    await vi.waitFor(() => expect(app.texts(CHIP_TITLES)).toEqual(['Heute']));
    app.button('Monat').click();
    await vi.waitFor(() => expect(app.texts('.mycel-calendar-week').length).toBeGreaterThan(3));
    expect(app.texts('.mycel-calendar-cell.is-today')).toHaveLength(1);
  });

  it('zeigt Einzelheiten neben dem Termin und ändert ihn von dort', async () => {
    const app = await start({
      'Kalender/A.ics': calendar(event('a', day(0), 'Pilzkunde', 'LOCATION:Raum 3')),
      '.mycel/calendar.json': JSON.stringify({ view: 'month' }),
    });
    await vi.waitFor(() => expect(app.texts(CHIP_TITLES)).toEqual(['Pilzkunde']));
    app.chip('Pilzkunde').click();
    await vi.waitFor(() => expect(app.texts('.mycel-calendar-card h3')).toEqual(['Pilzkunde']));
    expect(app.texts('.mycel-calendar-card')[0]).toContain('Raum 3');
    expect(app.chip('Pilzkunde').getAttribute('aria-expanded')).toBe('true');
    app.button('Ändern').click();
    await vi.waitFor(() => expect(app.texts('.mycel-event-form h2')).toEqual(['Termin ändern']));
    expect(app.texts('.mycel-calendar-card h3')).toEqual([]);
  });

  it('legt am angeklickten Tag einen Termin an und rückt ein offenes Formular dorthin', async () => {
    const app = await start({
      'Kalender/A.ics': calendar(event('a', day(0), 'Pilzkunde')),
      '.mycel/calendar.json': JSON.stringify({ view: 'month' }),
    });
    const cell = (index: number) =>
      document.querySelectorAll<HTMLElement>('.mycel-calendar-cell')[index]!;
    await vi.waitFor(() => expect(cell(0)).toBeDefined());
    cell(0).click();
    await vi.waitFor(() => expect(app.texts('.mycel-event-form h2')).toEqual(['Neuer Termin']));
    const first = app.field('Tag des Beginns').value;
    const title = document.querySelector<HTMLInputElement>('.mycel-event-form input')!;
    title.value = 'Ausflug';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    cell(2).click();
    await vi.waitFor(() => expect(app.field('Tag des Beginns').value).not.toBe(first));
    expect(app.field('Tag des Endes').value).toBe(app.field('Tag des Beginns').value);
    expect(document.querySelector<HTMLInputElement>('.mycel-event-form input')!.value).toBe(
      'Ausflug',
    );
  });

  const MODULE = {
    'Hydrologie/Vorlesungen/1. Vorlesung.md': '',
    'Hydrologie/Termine.md': [
      '---',
      `klausur: ${german(day(0))}`,
      '---',
      '',
      '| Termin | Datum | Thema |',
      '| --- | --- | --- |',
      `| 1 | ${german(day(0))} | Moore |`,
      '',
    ].join('\n'),
  };

  it('zeigt Vorlesungen, Klausuren und Tagesnotizen und blendet sie aus', async () => {
    const app = await start({ ...MODULE, [`${day(0)}.md`]: '' });
    await vi.waitFor(() =>
      expect(app.texts('.mycel-calendar-time')).toEqual(['Vorlesung', 'Klausur']),
    );
    expect(app.texts('.mycel-calendar-source')).toEqual([
      'Vorlesungen',
      'Klausuren',
      'Tagesnotizen',
    ]);
    app.button('Monat').click();
    await vi.waitFor(() => expect(app.texts(CHIP_TITLES)).toEqual(['Hydrologie', 'Hydrologie']));
    expect(app.texts('.mycel-calendar-week .mycel-calendar-note')).toHaveLength(1);
    app.chip('Vorlesung').click();
    await vi.waitFor(() =>
      expect(app.texts('.mycel-calendar-card button')).toEqual([
        'Mitschrift öffnen',
        'Fach öffnen',
      ]),
    );
    expect(app.texts('.mycel-calendar-card')[0]).toContain('Termin 1: Moore');

    app.button('Vorlesungen').click();
    app.button('Tagesnotizen').click();
    await vi.waitFor(() => expect(app.texts('.mycel-calendar-chip-time')).toEqual(['Klausur']));
    expect(app.texts('.mycel-calendar-week .mycel-calendar-note')).toEqual([]);
    expect(app.config.pluginOptions('calendar')).toMatchObject({
      hiddenNotes: ['lesson', 'daily'],
    });
    // Ausgeblendetes bleibt in der Auswahl.
    expect(app.texts('.mycel-calendar-source')).toHaveLength(3);
  });

  it('führt klassisch zu „Termine“, weil es dort keine Seiten von Ordnern gibt', async () => {
    const app = await start(MODULE, 'classic');
    await vi.waitFor(() => expect(app.texts('.mycel-calendar-entry')).toHaveLength(2));
    document.querySelectorAll<HTMLElement>('.mycel-calendar-entry')[1]!.click();
    await vi.waitFor(() =>
      expect(app.texts('.mycel-calendar-details button')).toEqual(['Termine öffnen']),
    );
  });
});

describe('Darstellung der Termine', () => {
  const occurrence = (start: string, end: string, allDay = false): CalendarOccurrence => ({
    key: start,
    uid: start,
    title: start,
    location: '',
    description: '',
    categories: [],
    links: [],
    cancelled: false,
    recurring: false,
    recurrence: null,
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
    ].map((each) => ({
      id: each.key,
      calendar: { path: 'A.ics' } as VaultFile,
      isReadOnly: false,
      color: '',
      occurrence: each,
    }));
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
