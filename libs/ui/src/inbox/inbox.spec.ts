import { EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  DisposableGroup,
  INBOX_VIEW_TYPE,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { VaultSession } from '../session/vault-session';
import { InboxActions } from './inbox-actions';
import { countInboxFiles, findInboxFolder } from './inbox-folder';
import { inboxPlugin, OPEN_INBOX_COMMAND } from './inbox-plugin';

const MODULE = {
  'Uni/Pilzkunde/Skripte/Pilzkunde_01_Hut.pdf': '',
  'Uni/Pilzkunde/Skripte/Pilzkunde_02_Stiel.pdf': '',
  'Uni/Pilzkunde/Übungen/Blatt 1.pdf': '',
  'Rezepte/Risotto.md': '',
};

async function setup(files: Record<string, string>, design = 'mycel') {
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
  inboxPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: TestBed.inject(EnvironmentInjector),
    disposables: new DisposableGroup(),
  });
  await inboxPlugin.onLayoutReady?.(workspace);

  const open = async () => {
    workbench.commands.execute(OPEN_INBOX_COMMAND);
    await vi.waitFor(() => expect(workspace.getLeavesOfType(INBOX_VIEW_TYPE)).toHaveLength(1));
    const [leaf] = workspace.getLeavesOfType(INBOX_VIEW_TYPE);
    document.body.append(leaf!.containerEl);
    await vi.waitFor(() => expect(document.querySelector('.mycel-inbox h1')).not.toBeNull());
  };
  const texts = (selector: string) =>
    [...document.querySelectorAll(selector)].map((el) =>
      el.textContent.replace(/\s+/g, ' ').trim(),
    );
  const button = (label: string) =>
    [...document.body.querySelectorAll<HTMLElement>('button, .suggestion-item')].find(
      (el) => (el.getAttribute('aria-label') ?? el.textContent).trim() === label,
    )!;
  const paths = () => vault.files().map(({ path }) => path);
  return { vault, workbench, workspace, open, texts, button, paths };
}

describe('Eingang', () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
  });

  it('schlägt je Datei einen Ort vor und legt sie erst auf Klick dort ab', async () => {
    const { open, texts, button, paths } = await setup({
      ...MODULE,
      'Eingang/Pilzkunde_03.pdf': '',
      'Eingang/Foto.jpg': '',
    });
    await open();
    await vi.waitFor(() =>
      expect(texts('.mycel-inbox-place')).toEqual([
        'Kein VorschlagDer Name passt zu keinem Ordner eindeutig.',
        'Nach Pilzkunde, Termin 3, SkriptUni / Pilzkunde / Skripte„Pilzkunde“ passt zum Dateinamen.',
      ]),
    );
    expect(paths()).toContain('Eingang/Pilzkunde_03.pdf');

    button('„Pilzkunde_03.pdf“ ablegen').click();
    await vi.waitFor(() => expect(paths()).toContain('Uni/Pilzkunde/Skripte/Pilzkunde_03.pdf'));
    await vi.waitFor(() => expect(texts('.mycel-inbox-file strong')).toEqual(['Foto.jpg']));
    button('Rückgängig').click();
    await vi.waitFor(() => expect(paths()).toContain('Eingang/Pilzkunde_03.pdf'));
    expect(paths()).not.toContain('Uni/Pilzkunde/Skripte/Pilzkunde_03.pdf');
  });

  it('nimmt alle Vorschläge an, trägt Termine ein und nimmt alles zusammen zurück', async () => {
    const note = 'Uni/Pilzkunde/Termine.md';
    const { vault, open, texts, button, paths } = await setup({
      ...MODULE,
      'Eingang/Übungsblatt Stiel.pdf': '',
      'Eingang/Pilzkunde_02_Stiel.pdf': '',
    });
    const before = paths().sort();
    await open();
    await vi.waitFor(() => expect(button('Alle 2 Vorschläge annehmen')).toBeDefined());
    expect(texts('.mycel-inbox-place small')).toEqual(
      expect.arrayContaining([
        'Den Namen gibt es dort schon, die Datei heißt „Pilzkunde_02_Stiel 1.pdf“.',
        'Mycel trägt den Termin in die Notiz „Termine“ ein.',
      ]),
    );
    button('Alle 2 Vorschläge annehmen').click();
    await vi.waitFor(() => expect(texts('.mycel-inbox-empty')).toEqual(['Der Eingang ist leer.']));
    await vi.waitFor(() => expect(button('Rückgängig')).toBeDefined());
    expect(paths()).toEqual(
      expect.arrayContaining([
        'Uni/Pilzkunde/Skripte/Pilzkunde_02_Stiel 1.pdf',
        'Uni/Pilzkunde/Übungen/Übungsblatt Stiel.pdf',
      ]),
    );
    expect(await vault.read(vault.getFile(note)!)).toContain('[[Übungsblatt Stiel.pdf]]');

    button('Rückgängig').click();
    await vi.waitFor(() => expect(paths().sort()).toEqual(before));
  });

  it('lässt den Ort selbst wählen', async () => {
    const { open, button, paths } = await setup({ ...MODULE, 'Eingang/Foto.jpg': '' });
    await open();
    await vi.waitFor(() => expect(button('Ort für „Foto.jpg“ wählen')).toBeDefined());
    button('Ort für „Foto.jpg“ wählen').click();
    await vi.waitFor(() => expect(button('Rezepte')).toBeDefined());
    expect(button('Eingang')).toBeUndefined();
    button('Rezepte').click();
    await vi.waitFor(() => expect(paths()).toContain('Rezepte/Foto.jpg'));
  });

  it('kopiert Dateien mit erlaubten Namen hinein und legt den Ordner an', async () => {
    const { vault, paths, button } = await setup(MODULE);
    expect(countInboxFiles(vault)).toBe(0);
    const names = ['Skript 1: Hut?.pdf', 'Notiz [alt].md', '.versteckt', 'Doppelt.pdf'];
    const files = [...names, 'Doppelt.pdf'].map((name) => new File(['Inhalt'], name));
    const broken = new File([''], 'Kaputt.pdf');
    broken.arrayBuffer = () => Promise.reject(new Error('nicht lesbar'));
    await TestBed.inject(InboxActions).add({ files: [broken, ...files], folders: 1 });
    expect(
      paths()
        .filter((path) => path.startsWith('Eingang/'))
        .sort(),
    ).toEqual([
      'Eingang/Doppelt 1.pdf',
      'Eingang/Doppelt.pdf',
      'Eingang/Notiz -alt-.md',
      'Eingang/Skript 1- Hut-.pdf',
      'Eingang/versteckt',
    ]);
    expect(await vault.read(vault.getFile('Eingang/Doppelt.pdf')!)).toBe('Inhalt');
    expect(document.body.textContent).toContain('„Kaputt.pdf“ ließ sich nicht kopieren');
    expect(document.body.textContent).toContain('Ordner nimmt der Eingang nicht an.');
    button('Rückgängig').click();
    await vi.waitFor(() => expect(findInboxFolder(vault)).toBeNull());
  });

  it('nutzt einen vorhandenen Ordner „Inbox“', async () => {
    const { vault, paths } = await setup({ ...MODULE, '00 Inbox/a.pdf': '' });
    await TestBed.inject(InboxActions).add({ files: [new File([''], 'b.pdf')], folders: 0 });
    expect(paths()).toContain('00 Inbox/b.pdf');
    expect(countInboxFiles(vault)).toBe(2);
  });

  it('bietet den Befehl nur in der neuen Oberfläche an', async () => {
    const { workbench, workspace } = await setup(MODULE, 'classic');
    workbench.commands.execute(OPEN_INBOX_COMMAND);
    expect(workspace.getLeavesOfType(INBOX_VIEW_TYPE)).toEqual([]);
  });
});
