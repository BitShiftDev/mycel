import { EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  BaseView,
  DisposableGroup,
  EMPTY_VIEW_TYPE,
  MemoryVaultAdapter,
  MetadataCache,
  TODAY_VIEW_TYPE,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
  type WorkspaceLeaf,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { loadLanguage, PROFILE_TEMPLATES, useProfile } from '@mycel/i18n';
import { extractMetadata } from '@mycel/markdown';
import moment from 'moment';
import { localDay } from '../folder-page/folder-content';
import { VaultSession } from '../session/vault-session';
import { OPEN_TODAY_PAGE_COMMAND, todayPlugin } from './today-plugin';

const inDays = (days: number) => localDay(moment().add(days, 'days').toDate());
const DAILY = `${localDay()}.md`;

/** Ein Fach mit Vorlesung heute und Klausur in neun Tagen. */
const MODULE = {
  'Uni/Pilzkunde/Skripte/Pilzkunde_01_Hut.pdf': '',
  'Uni/Pilzkunde/Skripte/Pilzkunde_02_Stiel.pdf': '',
  'Uni/Pilzkunde/Termine.md': [
    '---',
    `klausur: ${inDays(9)}`,
    '---',
    '| Termin | Datum | Thema |',
    '| --- | --- | --- |',
    `| 1 | ${inDays(-7)} | Hut |`,
    `| 2 | ${inDays(0)} | Stiel |`,
    `| 3 | ${inDays(7)} | Sporen |`,
  ].join('\n'),
};

class FileView extends BaseView {
  getViewType(): string {
    return 'datei';
  }

  getDisplayText(): string {
    return 'Datei';
  }
}

interface Options {
  readonly design?: string;
  readonly created?: boolean;
}

async function setup(files: Record<string, string>, { design = 'mycel', created }: Options = {}) {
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
  workbench.views.register('datei', (leaf: WorkspaceLeaf) => new FileView(leaf));
  workbench.views.registerExtensions(['md', 'pdf'], 'datei');
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const treeVersion = signal(0);
  const metadataVersion = signal(0);
  vault.on((event) => event.type !== 'modify' && treeVersion.update((count) => count + 1));
  metadataCache.on(() => metadataVersion.update((count) => count + 1));
  const session = {
    info: signal({ name: 'Test', root: '/test' }),
    vault: signal(vault),
    workspace: signal(workspace),
    workbench: signal(workbench),
    metadataCache: signal(metadataCache),
    treeVersion,
    metadataVersion,
    indexing: signal(false),
    error: signal<string | null>(null),
  };
  TestBed.configureTestingModule({ providers: [{ provide: VaultSession, useValue: session }] });
  todayPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: TestBed.inject(EnvironmentInjector),
    disposables: new DisposableGroup(),
    ...(created === undefined ? {} : { created }),
  });
  const start = async () => {
    void todayPlugin.onLayoutReady?.(workspace);
    await workspace.whenIdle();
  };
  const show = async () => {
    await start();
    const [leaf] = workspace.getLeavesOfType(TODAY_VIEW_TYPE);
    document.body.append(leaf!.containerEl);
    await vi.waitFor(() => expect(document.querySelector('.mycel-today-grid')).not.toBeNull());
  };
  const texts = (selector: string) =>
    [...document.querySelectorAll(selector)].map((el) =>
      el.textContent.replace(/\s+/g, ' ').trim(),
    );
  const read = (path: string) => vault.read(vault.getFile(path)!);
  return { vault, workbench, workspace, start, show, texts, read };
}

describe('Heute', () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
    localStorage.clear();
  });

  it('ersetzt nach dem Start nur einen leeren Tab der neuen Oberfläche', async () => {
    const cases: [Options, Record<string, string>, string][] = [
      [{}, { 'a.md': '' }, TODAY_VIEW_TYPE],
      [{ design: 'obsidian' }, { 'a.md': '' }, EMPTY_VIEW_TYPE],
      [{ created: true }, { 'a.md': '' }, EMPTY_VIEW_TYPE],
      [{}, {}, EMPTY_VIEW_TYPE],
    ];
    for (const [options, files, expected] of cases) {
      TestBed.resetTestingModule();
      const { workbench, workspace, start } = await setup(files, options);
      expect(workbench.commands.execute(OPEN_TODAY_PAGE_COMMAND)).toBe(false);
      await start();
      expect(workspace.activeLeaf?.model.view.type ?? EMPTY_VIEW_TYPE).toBe(expected);
    }
  });

  it('hält beim Start die Plugins danach nicht auf', async () => {
    const { workspace } = await setup({ 'a.md': '' });
    // Ein Promise ließe den Kalender warten, und Klicks auf ihn gingen solange ins Leere.
    expect(todayPlugin.onLayoutReady?.(workspace)).toBeUndefined();
    await workspace.whenIdle();
    expect(workspace.activeLeaf?.model.view.type).toBe(TODAY_VIEW_TYPE);
  });

  it('zeigt Vorlesung, Klausur und zuletzt Bearbeitetes', async () => {
    const { show, texts } = await setup(MODULE);
    await show();
    expect(texts('.mycel-today-lesson-text')).toEqual(['Heute, Termin 2PilzkundeStiel']);
    expect(texts('.mycel-today-lesson button')).toEqual(['Mitschrift beginnen', 'Ordner öffnen']);
    const [exam] = texts('[aria-labelledby="mycel-today-exams"] li');
    expect(exam).toContain('Pilzkunde');
    expect(exam).toContain('in 9 Tagen');
    expect(texts('[aria-labelledby="mycel-today-recent"] li')).toHaveLength(3);
  });

  it('zählt Konfliktkopien nicht mit', async () => {
    const { show, texts } = await setup({
      'Plan.md': '- [ ] Pilze suchen',
      'Plan (Konflikt, Handy, 2026-12-22).md': '- [ ] Pilze suchen',
    });
    await show();
    await vi.waitFor(() =>
      expect(texts('[aria-labelledby="mycel-today-tasks"] li')).toHaveLength(1),
    );
    expect(texts('[aria-labelledby="mycel-today-recent"] li')).toHaveLength(1);
  });

  it('nimmt Vorlesungen, Klausuren und Abgaben aus dem Kalender dazu', async () => {
    const event = (days: number, title: string, time: string, ...lines: string[]) =>
      [
        'BEGIN:VEVENT',
        `UID:${title}${days}`,
        `DTSTART${time ? '' : ';VALUE=DATE'}:${inDays(days).replaceAll('-', '')}${time}`,
        `SUMMARY:${title}`,
        ...lines,
        'END:VEVENT',
      ].join('\n');
    const { show, texts } = await setup({
      ...MODULE,
      'Uni/Bodenkunde/Skripte/Karte.pdf': '',
      '.mycel/calendar.json': JSON.stringify({
        subjects: [
          { title: 'Pilzkunde', folder: 'Uni/Pilzkunde' },
          { title: 'Bodenkunde', folder: 'Uni/Bodenkunde' },
        ],
      }),
      'Kalender/Studium.ics': [
        'BEGIN:VCALENDAR',
        event(0, 'Pilzkunde', 'T180000', 'LOCATION:Raum 3'),
        event(0, 'Bodenkunde', 'T083000'),
        event(9, 'Pilzkunde Klausur', 'T100000'),
        event(20, 'Bodenkunde schriftliche Abgabe', ''),
        'END:VCALENDAR',
      ].join('\n'),
    });
    await show();
    // Bodenkunde hat keine Nummer: Der Kalender beginnt erst mit dieser Vorlesung.
    expect(texts('.mycel-today-lesson-text')).toEqual([
      'Heute, 08:30Bodenkunde',
      'Heute, 18:00, Raum 3, Termin 2PilzkundeStiel',
    ]);
    expect(texts('#mycel-today-exams')).toEqual(['Klausuren und Abgaben']);
    const [exam, submission] = texts('[aria-labelledby="mycel-today-exams"] li');
    expect(exam).toMatch(/^Pilzkunde10:00, .*in 9 Tagen/);
    expect(submission).toMatch(/^BodenkundeAbgabein 20 Tagen/);
  });

  it('sagt, wo Termine einzutragen sind, wenn keiner mehr kommt', async () => {
    const { show, texts } = await setup({
      'Uni/Pilzkunde/Skripte/Pilzkunde_01_Hut.pdf': '',
      'Uni/Pilzkunde/Skripte/Pilzkunde_02_Stiel.pdf': '',
    });
    await show();
    expect(texts('.mycel-today-hint')[0]).toContain('Termine bearbeiten');
    expect(texts('.mycel-today-lesson')).toEqual([]);
  });

  it('zeigt je Notiz nur die ersten Aufgaben und holt den Rest auf Wunsch dazu', async () => {
    const tasks = (name: string) => [1, 2, 3, 4].map((n) => `- [ ] ${name} ${n}`).join('\n');
    const { show, texts } = await setup({ 'a.md': tasks('a'), 'b.md': tasks('b') });
    await show();
    await vi.waitFor(() => expect(texts('.mycel-today-task')).toHaveLength(6));
    expect(texts('.mycel-today h3')).toEqual([]);
    expect(texts('.mycel-today-more')).toEqual(['2 weitere anzeigen']);
    document.querySelector<HTMLElement>('.mycel-today-more')!.click();
    await vi.waitFor(() => expect(texts('.mycel-today-task')).toHaveLength(8));
    expect(texts('.mycel-today-more')).toEqual([]);
  });

  it('ordnet nach Fälligkeit und blendet Notizen auf Wunsch aus', async () => {
    const { show, texts, workbench } = await setup({
      'Plan.md': `- [ ] ${inDays(3)} Hut\n- [ ] **${inDays(0)}** Stiel\n- [ ] ${inDays(-2)} Sporen`,
      'Uni/Liste.md': '- [ ] irgendwann',
      'Uni/_Archiv/Alt.md': '- [ ] längst vorbei',
      'Uni/Probeklausur Pilzkunde.md': '- [ ] Aufgabe 1',
    });
    await show();
    const labels = () => texts('.mycel-today-task span');
    await vi.waitFor(() => expect(labels()).toHaveLength(4));
    expect(texts('.mycel-today h3')).toEqual(['Überfällig', 'Heute', 'Demnächst', 'Ohne Datum']);
    expect(labels().map((label) => label.split(' ').at(-1))).toEqual([
      'Sporen',
      'Stiel',
      'Hut',
      'irgendwann',
    ]);
    const row = [...document.querySelectorAll('.mycel-today-task')].at(-1)!;
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
    items.find((el) => el.textContent.includes('Ordner „Uni“'))!.click();
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    expect(workbench.config.pluginOptions('tasks')['excluded']).toContain('/Uni');
  });

  it('hakt eine Aufgabe in ihrer Notiz ab', async () => {
    const { show, texts, read } = await setup({
      'Plan.md': '# Plan\n\n- [x] fertig\n- [ ] **Beutel** anschneiden\n',
      'Vorlagen/Tag.md': '- [ ] aus der Vorlage',
      '.mycel/templates.json': JSON.stringify({ folder: 'Vorlagen' }),
    });
    await show();
    await vi.waitFor(() =>
      expect(texts('.mycel-today-task button')).toEqual(['Beutel anschneiden Plan']),
    );
    document.querySelector<HTMLInputElement>('.mycel-today-task input')!.click();
    await vi.waitFor(async () => expect(await read('Plan.md')).toContain('- [x] **Beutel**'));
    await vi.waitFor(() => expect(texts('.mycel-today-task')).toEqual([]));
    expect(texts('[aria-labelledby="mycel-today-tasks"] p')).toEqual(['Alles erledigt.']);
  });

  it('zeigt begonnene Aufgaben als „In Arbeit“ und hakt sie ab', async () => {
    const { show, texts, read } = await setup({
      'Plan.md': '- [/] Sporen zählen\n- [ ] Hut zeichnen\n- [-] gestrichen',
    });
    await show();
    await vi.waitFor(() => expect(texts('.mycel-today-task')).toHaveLength(2));
    expect(texts('.mycel-today-task')[0]).toMatch(/^Sporen zählen\s*In Arbeit · Plan$/);
    expect(texts('.mycel-task-started')).toHaveLength(1);
    document.querySelector<HTMLInputElement>('.mycel-today-task input')!.click();
    await vi.waitFor(async () => expect(await read('Plan.md')).toContain('- [x] Sporen zählen'));
  });

  it('zeigt Einheiten aus dem Lernplan statt unter den Aufgaben und hakt sie dort ab', async () => {
    const plan = 'Uni/Pilzkunde/Klausur/Lernplan Pilzkunde.md';
    const { show, texts, read } = await setup({
      [plan]: [
        `- [ ] **${inDays(-1)} (Mo) · 30 min** — Termin 01`,
        `- [ ] **${inDays(0)} (Di) · 45 min, abends** — [[Karteikarten Hut|Karten]] lernen`,
        `- [x] **${inDays(0)} (Di) · 20 min** — Brain Dump`,
        '- [ ] Klausurraum nachsehen',
      ].join('\n'),
      'Uni/Pilzkunde/Klausur/Karteikarten Hut.md':
        '> [!question] Was ist ein Hut?\n> > [!success]- Antwort\n> > Der obere Teil.\n',
    });
    await show();
    const today = '.mycel-study > ul .mycel-study-unit';
    await vi.waitFor(() => expect(texts(today)).toHaveLength(2));
    expect(texts('.mycel-study h2')).toEqual(['Heute lernen noch 45 min']);
    expect(texts(today)[0]).toContain('Pilzkunde45 min, abends');
    expect(texts(`${today} .mycel-study-link`)).toEqual(['Karten']);
    expect(texts('.mycel-study-overdue summary')).toEqual([
      expect.stringContaining('1 frühere Einheit ist noch offen'),
    ]);
    expect(texts('.mycel-study-cards span')).toEqual(['1 noch nie abgefragt']);
    await vi.waitFor(() =>
      expect(texts('.mycel-today-task button')).toEqual([
        'Klausurraum nachsehen Lernplan Pilzkunde',
      ]),
    );
    document.querySelector<HTMLInputElement>(`${today} input`)!.click();
    await vi.waitFor(async () =>
      expect(await read(plan)).toContain(`- [x] **${inDays(0)} (Di) · 45`),
    );
    await vi.waitFor(() => expect(texts('.mycel-study h2')).toEqual(['Heute lernen']));
  });

  it('spricht im Profil „Arbeit“ von Protokoll und Frist und lässt den Lernplan weg', async () => {
    await useProfile(PROFILE_TEMPLATES.work);
    try {
      const { show, texts } = await setup({
        ...MODULE,
        'Uni/Pilzkunde/Lernplan.md': `- [ ] **${inDays(0)} · 45 min** — Einarbeitung`,
        'Uni/Pilzkunde/Karteikarten Hut.csv': 'Frage,Antwort',
      });
      await show();
      expect(texts('.mycel-today-lesson button')).toEqual(['Protokoll beginnen', 'Ordner öffnen']);
      expect(texts('#mycel-today-exams')).toEqual(['Fristen']);
      // Was sonst unter „Heute lernen“ steht, bleibt als Aufgabe da.
      await vi.waitFor(() => expect(texts('.mycel-today-task')).toHaveLength(1));
      expect(texts('my-study-today')).toEqual([]);
    } finally {
      await loadLanguage('de');
    }
  });

  it('bietet keine Mitschrift an, wenn das Profil ihre Spalte ausblendet', async () => {
    await useProfile({ ...PROFILE_TEMPLATES.study, id: 'a', hidden: { notes: true } });
    try {
      const { show, texts } = await setup(MODULE);
      await show();
      const buttons = texts('.mycel-today-lesson button');
      expect(buttons).toContain('Ordner öffnen');
      expect(buttons).not.toContain('Mitschrift beginnen');
    } finally {
      await loadLanguage('de');
    }
  });

  it('spricht mit eigenen Begriffen auch in der Oberfläche', async () => {
    await useProfile({
      ...PROFILE_TEMPLATES.work,
      id: 'baustellen',
      terms: {
        area: ['Baustelle', 'Baustellen'],
        meeting: ['Begehung', 'Begehungen'],
        deadline: ['Abnahme', 'Abnahmen'],
        notes: 'Bericht',
      },
    });
    try {
      const { show, texts } = await setup({
        ...MODULE,
        'Uni/Pilzkunde/Plan.md': '- [ ] Gerüst bestellen',
        'Angebote.md': '- [ ] Angebot senden',
      });
      await show();
      expect(texts('.mycel-today-lesson button')).toEqual(['Bericht beginnen', 'Ordner öffnen']);
      expect(texts('#mycel-today-exams')).toEqual(['Abnahmen']);
      await vi.waitFor(() =>
        expect(texts('[aria-labelledby="mycel-today-tasks"] h3')).toEqual([
          'Pilzkunde',
          'Andere Aufgaben',
        ]),
      );
    } finally {
      await loadLanguage('de');
    }
  });

  describe('im Profil „Arbeit“', () => {
    beforeEach(() => useProfile(PROFILE_TEMPLATES.work));
    afterEach(() => loadLanguage('de'));

    const COMPANY = {
      'Projekte/Website/Termine.md': `| Termin | Datum | Thema |\n| --- | --- | --- |\n| 1 | ${inDays(0)} | Auftakt |`,
      'Projekte/Website/Protokoll 1.md': `- [ ] Texte anfragen @Anna\n- [ ] ${inDays(1)} Fotos planen @Ben`,
      'Projekte/Umzug/Plan.md': `- [ ] ${inDays(-2)} Server bestellen @Anna`,
      'Angebote.md': '- [ ] Angebot senden',
    };
    const projects = () =>
      [...document.querySelectorAll('[aria-labelledby="mycel-today-tasks"] h3')].map((heading) => [
        heading.textContent.trim(),
        ...[...heading.nextElementSibling!.querySelectorAll('li button > span')].map((el) =>
          el.textContent.replace(/\s+/g, ' ').trim(),
        ),
      ]);
    const choose = (value: string) => {
      const select = document.querySelector<HTMLSelectElement>('.mycel-people-filter')!;
      select.value = value;
      select.dispatchEvent(new Event('change'));
    };

    it('ordnet Aufgaben nach Projekt und zeigt auf Wunsch nur die einer Person', async () => {
      const { show, texts } = await setup(COMPANY);
      await show();
      await vi.waitFor(() =>
        expect(projects()).toEqual([
          ['Umzug', 'Server bestellen @Anna'],
          ['Website', 'Fotos planen @Ben', 'Texte anfragen @Anna'],
          ['Ohne Projekt', 'Angebot senden'],
        ]),
      );
      expect(texts('.mycel-today-task small')[0]).toMatch(/^War am .+ fällig · Plan$/);
      expect(texts('.mycel-today-task small')[1]).toBe('Morgen · Protokoll 1');
      expect(texts('.mycel-today-person')).toEqual(['@Anna', '@Ben', '@Anna']);
      expect(texts('.mycel-people-filter option')).toEqual([
        'Alle',
        'Anna (2)',
        'Ben (1)',
        'Ohne Zuständige',
      ]);
      choose('@Ben');
      await vi.waitFor(() => expect(projects()).toEqual([['Website', 'Fotos planen @Ben']]));
      expect(localStorage.getItem('mycel.task-people')).toBe('{"/test":"@Ben"}');
      choose('nobody');
      await vi.waitFor(() => expect(texts('.mycel-today-task')).toHaveLength(1));
    });

    it('ändert Zuständige über das Kontextmenü', async () => {
      const { show, texts, read } = await setup(COMPANY);
      await show();
      await vi.waitFor(() => expect(texts('.mycel-today-task')).toHaveLength(4));
      const item = (name: string) =>
        [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((el) =>
          el.textContent.includes(name),
        )!;
      const openMenu = () => {
        const row = [...document.querySelectorAll('.mycel-today-task')].at(-1)!;
        row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        item('Zuständig').click();
      };
      openMenu();
      item('Ben').click();
      await vi.waitFor(async () =>
        expect(await read('Angebote.md')).toBe('- [ ] Angebot senden @Ben'),
      );
      await vi.waitFor(() => expect(texts('.mycel-people-filter option')).toContain('Ben (2)'));

      openMenu();
      item('Andere Person').click();
      const input = document.querySelector<HTMLInputElement>('.mycel-text-dialog input')!;
      input.value = 'Carla Maria Voss';
      input.form!.dispatchEvent(new Event('submit', { cancelable: true }));
      await vi.waitFor(async () =>
        expect(await read('Angebote.md')).toBe('- [ ] Angebot senden @Ben @[[Carla Maria Voss]]'),
      );
    });

    it('zeigt heutige Termine ohne Projekt und beginnt Protokolle mit einer Vorlage', async () => {
      const event = (title: string, start: string, ...lines: string[]) => [
        'BEGIN:VEVENT',
        `UID:${title}`,
        start,
        `SUMMARY:${title}`,
        ...lines,
        'END:VEVENT',
      ];
      const day = (offset: number) => inDays(offset).replaceAll('-', '');
      const { show, texts, vault, read } = await setup({
        'Projekte/Website/Termine.md': COMPANY['Projekte/Website/Termine.md'],
        '.mycel/calendar.json': JSON.stringify({
          subjects: [{ title: 'Website', folder: 'Projekte/Website' }],
        }),
        'Kalender/Arbeit.ics': [
          'BEGIN:VCALENDAR',
          ...event('Teamrunde', `DTSTART:${day(0)}T090000`, 'LOCATION:Küche'),
          ...event('Website', `DTSTART:${day(0)}T140000`),
          ...event('Betriebsferien', `DTSTART;VALUE=DATE:${day(0)}`),
          ...event('Zahnarzt', `DTSTART:${day(1)}T090000`),
          'END:VCALENDAR',
        ].join('\n'),
      });
      await show();
      expect(texts('#mycel-today-events')).toEqual(['Weitere Termine heute']);
      expect(texts('[aria-labelledby="mycel-today-events"] li')).toEqual([
        'Betriebsferienganztägig',
        'TeamrundeKüche09:00',
      ]);
      document.querySelector<HTMLElement>('.mycel-today-lesson .mod-cta')!.click();
      const path = 'Projekte/Website/Protokoll 1 Auftakt.md';
      await vi.waitFor(() => expect(vault.getFile(path)).not.toBeNull());
      expect(await read(path)).toContain(`datum: ${inDays(0)}\n`);
      expect(await read(path)).toContain('# Protokoll 1 Auftakt\n');
    });
  });

  it('zeigt Lernplan und Karteikarten auch zusammen mit Zuständigen', async () => {
    const { study } = PROFILE_TEMPLATES;
    await useProfile({ ...study, features: { ...study.features, assignees: true } });
    try {
      const { show, texts } = await setup({
        ...MODULE,
        'Uni/Pilzkunde/Lernplan.md': `- [ ] **${inDays(0)} · 45 min** — Hut wiederholen`,
        'Uni/Pilzkunde/Karteikarten Hut.md':
          '> [!question] Was ist ein Hut?\n> > [!success]- Antwort\n> > Der obere Teil.\n',
        'Uni/Pilzkunde/Gruppe.md': `- [ ] ${inDays(1)} Folien teilen @Ben\n- [ ] Raum buchen @Anna`,
      });
      await show();
      await vi.waitFor(() =>
        expect(texts('.mycel-study h2')).toEqual(['Heute lernen noch 45 min']),
      );
      await vi.waitFor(() =>
        expect(texts('.mycel-study-cards span')).toEqual(['1 noch nie abgefragt']),
      );
      // Die Einheit aus dem Lernplan steht nicht noch einmal als Aufgabe da.
      await vi.waitFor(() => expect(texts('.mycel-today-person')).toEqual(['@Ben', '@Anna']));
      expect(texts('.mycel-today-task')).toHaveLength(2);
      expect(texts('.mycel-people-filter option')).toContain('Ben (1)');
      // Nach Projekt ordnet ein anderer Baustein, und die Begriffe kommen weiter aus der Vorlage.
      expect(texts('.mycel-today-project')).toEqual([]);
      expect(texts('.mycel-today-lesson button')).toContain('Mitschrift beginnen');
    } finally {
      await loadLanguage('de');
    }
  });

  it('nennt an einem freien Tag die nächste Einheit', async () => {
    const { show, texts } = await setup({
      'Uni/IT/Lernplan IT.md': `- [ ] **${inDays(1)} · 120 min** — Termin 02`,
    });
    await show();
    await vi.waitFor(() =>
      expect(texts('.mycel-study p')).toEqual([
        'Heute steht nichts im Lernplan. Weiter geht es morgen mit IT, 2 h.',
      ]),
    );
    expect(texts('.mycel-study-cards')).toEqual([]);
  });

  it('hält einen Gedanken in der Tagesnotiz fest und legt sie dafür an', async () => {
    const { show, texts, read, vault } = await setup({ 'a.md': '' });
    await show();
    const keep = async (thought: string) => {
      const input = document.querySelector<HTMLInputElement>('.mycel-today-thought input')!;
      input.value = thought;
      input.dispatchEvent(new Event('input'));
      const form = document.querySelector('.mycel-today-thought')!;
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      await vi.waitFor(async () => {
        expect(vault.getFile(DAILY)).not.toBeNull();
        expect(await read(DAILY)).toContain(thought);
      });
      await vi.waitFor(() => expect(input.value).toBe(''));
    };
    await keep('Stroh besorgen');
    await keep('Kaffeesatz sammeln');
    expect(await read(DAILY)).toBe('- Stroh besorgen\n- Kaffeesatz sammeln\n');
    await vi.waitFor(() =>
      expect(texts('.mycel-today-line')).toEqual(['Stroh besorgen', 'Kaffeesatz sammeln']),
    );
  });
});
