import { EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  BaseView,
  DisposableGroup,
  FOLDER_PAGE_VIEW_TYPE,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
  type WorkspaceLeaf,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { loadLanguage, PROFILE_TEMPLATES, useProfile } from '@mycel/i18n';
import { extractMetadata } from '@mycel/markdown';
import { VaultSession } from '../session/vault-session';
import { localDay } from './folder-content';
import { folderPagePlugin, OPEN_FOLDER_PAGE_COMMAND } from './folder-page-plugin';

/** Steht für Editor und PDF-Ansicht. */
class FileView extends BaseView {
  private file = '';
  getViewType(): string {
    return 'datei';
  }
  getDisplayText(): string {
    return this.file;
  }
  override getState(): Record<string, unknown> {
    return { file: this.file };
  }
  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    this.file = String(state['file']);
  }
}

const MODULE = {
  'Uni/Pilzkunde/Skripte/Pilzkunde_01_Hut.pdf': '',
  'Uni/Pilzkunde/Skripte/Pilzkunde_02_Stiel.pdf': '',
  'Uni/Pilzkunde/Skripte/Leitfaden.pdf': '',
  'Uni/Pilzkunde/Vorlesungen/Mitschrift 1.md':
    '- [ ] Skizze zum [[Hut|Fruchtkörper]]\n- [x] Fertig',
  'Uni/Pilzkunde/Übungen/Blatt 2.pdf': '',
  'Uni/Pilzkunde/Klausur/Lernzettel.md': '',
  'Uni/Pilzkunde/Modulhandbuch.pdf': '',
  'Uni/Aushang.md': '',
};

async function setup(files: Record<string, string> = MODULE, design = 'mycel') {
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
  await metadataCache.initialize();
  workbench.views.register('datei', (leaf: WorkspaceLeaf) => new FileView(leaf));
  workbench.views.registerExtensions(['md', 'pdf'], 'datei');
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  workspace.setTrailsEnabled(design === 'mycel');

  const treeVersion = signal(0);
  const metadataVersion = signal(0);
  vault.on((event) => event.type !== 'modify' && treeVersion.update((count) => count + 1));
  metadataCache.on(() => metadataVersion.update((count) => count + 1));
  const session = {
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
  folderPagePlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: TestBed.inject(EnvironmentInjector),
    disposables: new DisposableGroup(),
  });
  await folderPagePlugin.onLayoutReady?.(workspace);

  const open = async (path: string) => {
    const leaf = await workspace.showFolder(path);
    document.body.append(leaf.containerEl);
    await vi.waitFor(() => expect(leaf.containerEl.querySelector('h1')).not.toBeNull());
    return leaf;
  };
  const page = () => document.body.querySelector<HTMLElement>('.mycel-folder-page')!;
  const texts = (selector: string) =>
    [...page().querySelectorAll(selector)].map((el) => el.textContent.replace(/\s+/g, ' ').trim());
  const button = (label: string) =>
    [...document.body.querySelectorAll<HTMLElement>('button, .menu-item')].find(
      (el) => (el.getAttribute('aria-label') ?? el.textContent).trim() === label,
    )!;
  return { vault, workbench, workspace, open, page, texts, button };
}

describe('Ordnerseite', () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
  });

  it('zeigt je Termin seine Unterlagen und was fehlt', async () => {
    const { open, texts } = await setup();
    await open('Uni/Pilzkunde');
    expect(texts('.mycel-lessons tbody tr')).toEqual([
      '1 Hut PDF Notiz Anlegen fehlt noch',
      '2 Stiel PDF Anlegen Anlegen PDF',
    ]);
    expect(texts('.mycel-folder-summary')).toEqual(['Bis heute fehlen 2 Unterlagen.']);
    expect(texts('.is-missing')).toHaveLength(1);
    expect(texts('.mycel-folder-main h2')).toEqual([
      'Noch ohne Termin',
      'Weitere Ordner',
      'Weitere Dateien',
    ]);
    await vi.waitFor(() =>
      expect(texts('.mycel-folder-task')).toEqual(['Skizze zum Fruchtkörper Mitschrift 1']),
    );
  });

  it('legt eine fehlende Notiz an und öffnet das Skript daneben', async () => {
    const { vault, workspace, open, texts, button } = await setup();
    const leaf = await open('Uni/Pilzkunde');
    button('Mitschrift zu Termin 2 anlegen').click();
    const path = 'Uni/Pilzkunde/Vorlesungen/Mitschrift 2 Stiel.md';
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe(path));
    const opened = workspace.layout
      .leaves(workspace.layout.main)
      .map((model) => workspace.getLeafById(model.id)?.view?.getDisplayText());
    expect(opened).toEqual(['Pilzkunde', 'Uni/Pilzkunde/Skripte/Pilzkunde_02_Stiel.pdf', path]);

    workspace.setActiveLeaf(leaf);
    await vi.waitFor(() =>
      expect(texts('.mycel-lessons tbody tr')[1]).toBe('2 Stiel PDF Notiz Anlegen PDF'),
    );
    button('Rückgängig').click();
    await vi.waitFor(() => expect(vault.getFile(path)).toBeNull());
  });

  it('hält eine Zuordnung in „Termine“ fest und nimmt sie zurück', async () => {
    const { vault, open, texts, button } = await setup();
    await open('Uni/Pilzkunde');
    button('„Leitfaden“ einem Termin zuordnen').click();
    button('Termin 2: Stiel').click();
    const path = 'Uni/Pilzkunde/Termine.md';
    await vi.waitFor(() =>
      expect(texts('.mycel-lessons tbody tr')[1]).toBe('2 Stiel 2 Dateien Anlegen Anlegen PDF'),
    );
    expect(texts('h2')).not.toContain('Noch ohne Termin');
    expect(await vault.read(vault.getFile(path)!)).toContain(
      '| 2 |  | Stiel | [[Leitfaden.pdf]] |',
    );

    button('Rückgängig').click();
    await vi.waitFor(() => expect(texts('h2')).toContain('Noch ohne Termin'));
    expect(vault.getFile(path)).toBeNull();
  });

  it('führt eine eigene Spalte des Profils wie die übrigen', async () => {
    await useProfile({ ...PROFILE_TEMPLATES.study, id: 'a', columns: { c1: 'Rechnung' } });
    try {
      const { vault, open, texts, button } = await setup({
        ...MODULE,
        'Uni/Pilzkunde/Termine.md':
          '| Termin | Rechnung | Ort |\n| --- | --- | --- |\n| 1 | [[Modulhandbuch.pdf]] | Wald |\n',
      });
      await open('Uni/Pilzkunde');
      expect(texts('.mycel-lessons thead th').at(-1)).toBe('Rechnung');
      expect(texts('.mycel-lessons tbody tr')[0]).toBe('1 Hut PDF Notiz Anlegen fehlt noch PDF');
      button('Rechnung zu Termin 1: PDF').dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
      );
      button('Termin zuordnen').click();
      button('Termin 2: Stiel').click();
      const note = vault.getFile('Uni/Pilzkunde/Termine.md')!;
      await vi.waitFor(async () =>
        expect(await vault.read(note)).toBe(
          '| Termin | Rechnung | Ort |\n| --- | --- | --- |\n| 1 |  | Wald |\n| 2 | [[Modulhandbuch.pdf]] |  |\n',
        ),
      );
    } finally {
      await loadLanguage('de');
    }
  });

  describe('mit ausgeblendeten Spalten', () => {
    const note =
      '| Termin | Rechnung |\n| --- | --- |\n| 1 | [[Modulhandbuch.pdf]] |\n| 2 | [[Leitfaden.pdf]] |\n';
    const leitfaden = 'Uni/Pilzkunde/Skripte/Leitfaden.pdf';

    async function openHiding(hidden: Readonly<Record<string, true>>) {
      const { study } = PROFILE_TEMPLATES;
      await useProfile({ ...study, id: 'a', columns: { c1: 'Rechnung' }, hidden });
      const opened = await setup({ ...MODULE, 'Uni/Pilzkunde/Termine.md': note });
      await opened.open('Uni/Pilzkunde');
      return opened;
    }
    const showMenu = (page: HTMLElement) =>
      page
        .querySelector(`[data-path="${leitfaden}"]`)!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    afterEach(() => loadLanguage('de'));

    it('führt ihre Dateien unter den weiteren', async () => {
      const { page, texts, button } = await openHiding({ 'own:c1': true, exercise: true });
      expect(texts('.mycel-lessons thead th').slice(1)).toEqual([
        'Skript',
        'Mitschrift',
        'Zusammenfassung',
      ]);
      expect(texts('.mycel-folder-main section:last-child .mycel-folder-row-name')).toEqual([
        'Blatt 2',
        'Leitfaden',
        'Modulhandbuch',
      ]);
      showMenu(page());
      button('Termin zuordnen').click();
      expect(button('Als Skript')).toBeDefined();
      expect(button('Als Rechnung')).toBeUndefined();
    });

    it('kommt auch ohne eine einzige Spalte aus', async () => {
      const standard = { script: true, notes: true, summary: true, exercise: true } as const;
      const { page, texts, button } = await openHiding({ ...standard, 'own:c1': true });
      expect(texts('.mycel-lessons tbody tr')).toEqual(['1 Hut', '2 Stiel']);
      expect(texts('.mycel-folder-main section:last-child .mycel-folder-row-name')).toHaveLength(6);
      showMenu(page());
      expect(button('In neuem Tab öffnen')).toBeDefined();
      expect(button('Termin zuordnen')).toBeUndefined();
    });
  });

  it('zeigt Termine aus dem Kalender und schreibt sie erst auf Wunsch in „Termine“', async () => {
    const inDays = (days: number) => {
      const date = new Date();
      date.setDate(date.getDate() + days);
      return localDay(date);
    };
    const event = (days: number, title = 'Pilzkunde') =>
      [
        'BEGIN:VEVENT',
        `UID:${title}${days}`,
        `DTSTART:${inDays(days).replaceAll('-', '')}T180000`,
        `SUMMARY:${title}`,
        'LOCATION:Raum 3',
        'END:VEVENT',
      ].join('\n');
    const { vault, open, texts, button } = await setup({
      ...MODULE,
      '.mycel/calendar.json': JSON.stringify({
        subjects: [{ title: 'Pilzkunde', folder: 'Uni/Pilzkunde' }],
      }),
      'Kalender/Studium.ics': [
        'BEGIN:VCALENDAR',
        event(-90, 'Einführungswoche'),
        ...[-7, 0, 7].map((days) => event(days)),
        event(20, 'Pilzkunde Klausur'),
        'END:VCALENDAR',
      ].join('\n'),
    });
    await open('Uni/Pilzkunde');
    const rows = texts('.mycel-lessons tbody th');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toBe('2 Stiel Heute, 18:00, Raum 3');
    expect(rows[2]).toMatch(/^3 Termin 3 .*, 18:00, Raum 3$/);
    expect(texts('.mycel-folder-summary')[0]).toMatch(
      /^Klausur am .*, 18:00, Raum 3, noch 20 Tage\./,
    );
    const path = 'Uni/Pilzkunde/Termine.md';
    expect(vault.getFile(path)).toBeNull();

    button('In Termine übernehmen').click();
    await vi.waitFor(() => expect(button('In Termine übernehmen')).toBeUndefined());
    const text = await vault.read(vault.getFile(path)!);
    expect(text).toContain(`klausur: ${inDays(20)}`);
    expect(text).toContain(`| 2 | ${inDays(0).split('-').reverse().join('.')} | Stiel |`);
    expect(document.body.textContent).toContain('In „Termine“ übernommen: 3 Termine und Klausur.');
    button('Rückgängig').click();
    await vi.waitFor(() => expect(vault.getFile(path)).toBeNull());
  });

  it('zeigt Ordner ohne Termine als Liste und Module darin mit ihrem Stand', async () => {
    const { workspace, open, page, texts } = await setup();
    await open('Uni');
    expect(texts('.mycel-lessons')).toEqual([]);
    expect(texts('.mycel-folder-card')).toEqual([
      'Pilzkunde2 Termine, 7 DateienUnterlagen 2 fehlen',
    ]);
    expect(texts('.mycel-folder-row-name')).toEqual(['Aushang']);
    page().querySelector<HTMLElement>('.mycel-folder-card')!.click();
    await vi.waitFor(() => expect(workspace.getActiveFolder()).toBe('Uni/Pilzkunde'));
    await vi.waitFor(() => expect(texts('h1')).toEqual(['Pilzkunde']));
    page().querySelector<HTMLElement>('.mycel-folder-parents button')!.click();
    await vi.waitFor(() => expect(texts('h1')).toEqual(['Test']));
  });

  it('lässt Einheiten aus dem Lernplan und Aufgaben aus Vorlagen weg wie „Heute“', async () => {
    const { open, texts, workbench } = await setup({
      'Uni/IT/Lernplan IT.md':
        '- [ ] **2026-01-05 · 60 min** — Termin 01\n- [ ] Raum nachsehen\n- [ ] Buch leihen bis 31.02.2027',
      'Uni/Vorlagen/Tag.md': '- [ ] aus der Vorlage',
      '.mycel/templates.json': JSON.stringify({ folder: 'Uni/Vorlagen' }),
    });
    await open('Uni');
    await vi.waitFor(() =>
      expect(texts('.mycel-folder-task')).toEqual([
        'Raum nachsehen Lernplan IT',
        'Buch leihen bis 31.02.2027 Lernplan IT',
      ]),
    );
    expect(texts('.mycel-folder-tasks h3')).toEqual([]);
    // Ein anderer Vorlagenordner gilt sofort.
    await workbench.config.updatePluginOptions('templates', { folder: 'Uni/IT' });
    await vi.waitFor(() => expect(texts('.mycel-folder-task')).toEqual(['aus der Vorlage Tag']));
  });

  it('folgt dem Ordner beim Umbenennen und schließt sich, wenn er weg ist', async () => {
    const { vault, workspace, open, texts } = await setup();
    const leaf = await open('Uni/Pilzkunde');
    await vault.rename(vault.getFolder('Uni')!, 'Studium');
    expect(leaf.getViewState().state).toEqual({ folder: 'Studium/Pilzkunde' });
    await vi.waitFor(() =>
      expect(texts('.mycel-folder-parents button')).toEqual(['Test', 'Studium']),
    );
    await vault.trash(vault.getFolder('Studium')!);
    expect(workspace.getLeavesOfType(FOLDER_PAGE_VIEW_TYPE)).toEqual([]);
  });

  it('bietet den Befehl nur in der neuen Oberfläche an', async () => {
    const { workbench, workspace } = await setup();
    await workspace.showFile('Uni/Aushang.md');
    workbench.commands.execute(OPEN_FOLDER_PAGE_COMMAND);
    await vi.waitFor(() => expect(workspace.getActiveFolder()).toBe('Uni'));
    TestBed.resetTestingModule();
    const classic = await setup(MODULE, 'classic');
    classic.workbench.commands.execute(OPEN_FOLDER_PAGE_COMMAND);
    expect(classic.workspace.getActiveFolder()).toBeNull();
  });
});
