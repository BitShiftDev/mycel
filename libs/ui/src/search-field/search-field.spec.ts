import { EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  DisposableGroup,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { createInlineSearchBackend, SearchEngine, VaultSearch, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import {
  COMMAND_PALETTE_COMMAND,
  commandPalettePlugin,
} from '../command-palette/command-palette-plugin';
import { LinkNavigation } from '../links/link-navigation';
import { PdfSearchStatus } from '../pdf/pdf-search-status';
import { VaultSession } from '../session/vault-session';
import { SWITCHER_COMMAND, switcherPlugin } from '../switcher/switcher-plugin';
import { SearchField } from './search-field';
import { SEARCH_FIELD_COMMAND, searchFieldPlugin } from './search-field-plugin';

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
  const search = new VaultSearch(
    vault,
    metadataCache,
    createInlineSearchBackend(new SearchEngine()),
  );
  await metadataCache.initialize();
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const showFile = vi.spyOn(workspace, 'showFile').mockResolvedValue(null);
  const session = {
    vault: signal(vault),
    workspace: signal(workspace),
    workbench: signal(workbench),
    metadataCache: signal(metadataCache),
    search: signal(search),
    indexing: signal(false),
    error: signal<string | null>(null),
  };
  const navigation = { openFile: vi.fn(), revealRange: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: VaultSession, useValue: session },
      { provide: LinkNavigation, useValue: navigation },
    ],
  });
  const ran = vi.fn();
  workbench.commands.register({ id: 'test:sporen', name: 'Sporen zählen', run: ran });
  for (const plugin of [commandPalettePlugin, switcherPlugin, searchFieldPlugin]) {
    plugin.load({
      info: { name: 'Test', root: '/test' },
      workbench,
      vault,
      metadataCache,
      search,
      injector: TestBed.inject(EnvironmentInjector),
      disposables: new DisposableGroup(),
    });
    await plugin.onLayoutReady?.(workspace);
  }

  const texts = (selector: string) =>
    [...document.querySelectorAll(selector)].map((el) => el.textContent.trim());
  const open = async (commandId = SEARCH_FIELD_COMMAND) => {
    expect(workbench.commands.execute(commandId)).toBe(true);
    await vi.waitFor(() => expect(document.querySelector('.prompt-input')).not.toBeNull());
    const inputEl = document.querySelector<HTMLInputElement>('.prompt-input')!;
    const type = (text: string) => {
      inputEl.value = text;
      inputEl.dispatchEvent(new Event('input'));
    };
    return { inputEl, type };
  };
  const press = (key: string, init: KeyboardEventInit = {}) =>
    workbench.keymap.handleKeydown(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
  const choose = (text: string) =>
    [...document.querySelectorAll<HTMLElement>('.suggestion-item')]
      .find((el) => el.textContent.includes(text))!
      .click();
  return { vault, workbench, search, navigation, showFile, ran, texts, open, press, choose };
}

const FILES = {
  'Pilze/Sporen.md': 'Der Hut trägt Lamellen.',
  'Pilze/Hut.md': 'Unter dem Hut reifen die Sporen.',
  'Skript 3.pdf': '',
};

describe('gemeinsames Suchfeld', () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
  });

  it('findet Dateien, Befehle und Text, auch in PDFs, mit einer Eingabe', async () => {
    const { vault, search, navigation, open, texts, choose } = await setup(FILES);
    search.setPages(vault.getFile('Skript 3.pdf')!, ['Titel', 'Sporen keimen']);
    const { type } = await open();
    type('sporen');
    await vi.waitFor(() =>
      expect(texts('.suggestion-heading')).toEqual(['Dateien', 'Befehle', 'In Notizen', 'In PDFs']),
    );
    choose('Skript 3, Seite 2');
    await vi.waitFor(() =>
      expect(navigation.openFile).toHaveBeenCalledWith(
        'Skript 3.pdf',
        expect.anything(),
        '#page=2',
      ),
    );
    expect(document.querySelector('.prompt')).toBeNull();
  });

  it('springt in einer Notiz zur Textstelle', async () => {
    const { navigation, open, texts, choose } = await setup(FILES);
    const { type } = await open();
    type('reifen');
    await vi.waitFor(() => expect(texts('.suggestion-heading')).toContain('In Notizen'));
    choose('Unter dem Hut');
    await vi.waitFor(() =>
      expect(navigation.revealRange).toHaveBeenCalledWith(
        'Pilze/Hut.md',
        14,
        20,
        expect.anything(),
        { focus: true },
      ),
    );
  });

  it('stellt sich hinter Strg+O auf Dateien, hinter Strg+P auf Befehle ein', async () => {
    const { open, press, texts, ran, showFile } = await setup(FILES);
    await open(SWITCHER_COMMAND);
    expect(texts('.mycel-search-field-filters .is-active')).toEqual(['Dateien']);
    expect(texts('.suggestion-title')).toHaveLength(3);
    press('Tab');
    expect(texts('.mycel-search-field-filters .is-active')).toEqual(['Notizen']);
    press('Tab', { shiftKey: true });
    press('Enter');
    await vi.waitFor(() => expect(showFile).toHaveBeenCalledOnce());

    const { type } = await open(COMMAND_PALETTE_COMMAND);
    expect(texts('.mycel-search-field-filters .is-active')).toEqual(['Befehle']);
    type('sporen');
    await vi.waitFor(() => expect(texts('.suggestion-item')).toHaveLength(1));
    press('Enter');
    await vi.waitFor(() => expect(ran).toHaveBeenCalledOnce());
  });

  it('behält die Auswahl, wenn Treffer im Text nachkommen', async () => {
    const { search, open, press, texts } = await setup(FILES);
    const { type } = await open();
    let answer = () => {};
    const wait = new Promise<void>((resolve) => (answer = resolve));
    const original = search.search.bind(search);
    vi.spyOn(search, 'search').mockImplementation(async (...args) => {
      await wait;
      return original(...args);
    });
    type('sporen');
    await vi.waitFor(() => expect(texts('.suggestion-heading')).toEqual(['Dateien', 'Befehle']));
    press('ArrowDown');
    expect(texts('.is-selected')[0]).toContain('Sporen zählen');
    answer();
    await vi.waitFor(() => expect(texts('.suggestion-heading')).toContain('In Notizen'));
    expect(texts('.is-selected')[0]).toContain('Sporen zählen');
  });

  it('legt eine Notiz an, wenn es noch keine gibt', async () => {
    const { vault, open, texts, choose } = await setup(FILES);
    const { type } = await open();
    type('Zunderschwamm');
    await vi.waitFor(() => expect(texts('.mod-create')).toHaveLength(1));
    choose('Zunderschwamm');
    await vi.waitFor(() => expect(vault.getFile('Zunderschwamm.md')).not.toBeNull());
  });

  it('sagt, solange noch PDFs fehlen, und überlebt unfertige Abfragen', async () => {
    const { open, texts } = await setup(FILES);
    TestBed.inject(PdfSearchStatus).update(2);
    const { type } = await open();
    expect(texts('.mycel-search-field-note')).toEqual([
      'Mycel liest noch 2 PDFs, Treffer darin können fehlen.',
    ]);
    type('"hut');
    await vi.waitFor(() => expect(texts('.prompt-results')).toHaveLength(1));
    type('hut');
    await vi.waitFor(() => expect(texts('.suggestion-heading')).toContain('In Notizen'));
  });

  it('bleibt klassisch bei Quick Switcher und Befehlspalette', async () => {
    const { workbench, open } = await setup(FILES, 'obsidian');
    expect(workbench.commands.execute(SEARCH_FIELD_COMMAND)).toBe(false);
    await open(SWITCHER_COMMAND);
    expect(document.querySelector('.mycel-search-field')).toBeNull();
  });

  it('ist nach dem Wechsel zur neuen Oberfläche sofort bereit', async () => {
    const { workbench } = await setup(FILES, 'obsidian');
    const field = TestBed.inject(SearchField);
    const preload = vi.spyOn(field, 'preload');
    await workbench.appearance.setDesign('mycel');
    await vi.waitFor(() => expect(preload).toHaveBeenCalled());
    await preload.mock.results[0]!.value;
    // Ohne Warten: Was man gleich nach dem Kürzel tippt, muss im Feld landen.
    workbench.commands.execute(COMMAND_PALETTE_COMMAND);
    expect(document.activeElement).toBe(document.querySelector('.mycel-search-field input'));
  });
});
