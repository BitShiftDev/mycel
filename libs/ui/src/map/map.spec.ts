import { EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  BaseView,
  DisposableGroup,
  MAP_VIEW_TYPE,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
  type WorkspaceLeaf,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { OPEN_GRAPH_COMMAND } from '../graph/graph-plugin';
import { VaultSession } from '../session/vault-session';
import { OPEN_MAP_COMMAND } from './map-ids';
import { mapPlugin } from './map-plugin';
import { MINI_MAP_CLOSED_KEY, MiniMap } from './mini-map';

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

const NOTES = {
  'Myzel.md': '[[Substrat]] und [[Hyphen]] ![[Foto.png]]',
  'Substrat.md': '[[Hyphen]]',
  'Hyphen.md': '[[Zellwand]]',
  'Zellwand.md': '',
  'Allein.md': '',
  'Foto.png': '',
};

async function setup(files: Record<string, string> = NOTES, design = 'mycel') {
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
  workbench.commands.register({ id: OPEN_GRAPH_COMMAND, name: 'Graph', run: vi.fn() });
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
  vault.on((event) => event.type !== 'modify' && treeVersion.update((count) => count + 1));
  const lastActiveFile = signal<string | null>('Myzel.md');
  const session = {
    vault: signal(vault),
    workspace: signal(workspace),
    workbench: signal(workbench),
    metadataCache: signal(metadataCache),
    layout: signal(null),
    lastActiveFile,
    treeVersion,
    metadataVersion: signal(0),
    indexing: signal(false),
    error: signal<string | null>(null),
  };
  TestBed.configureTestingModule({ providers: [{ provide: VaultSession, useValue: session }] });
  const disposables = new DisposableGroup();
  mapPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: TestBed.inject(EnvironmentInjector),
    disposables,
  });
  await mapPlugin.onLayoutReady?.(workspace);
  return { vault, workbench, workspace, lastActiveFile, disposables };
}

const names = () =>
  [...document.querySelectorAll('.mycel-map-node')].map((el) =>
    (el.querySelector('.mycel-map-name')?.textContent ?? '').trim(),
  );
const click = (selector: string, text: string, init: MouseEventInit = {}) => {
  const element = [...document.querySelectorAll<HTMLElement>(selector)].find((el) =>
    el.textContent?.includes(text),
  );
  if (!element) throw new Error(`„${text}“ fehlt`);
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
};

async function openMap(context: Awaited<ReturnType<typeof setup>>) {
  context.workbench.commands.execute(OPEN_MAP_COMMAND);
  await vi.waitFor(() => expect(context.workspace.getLeavesOfType(MAP_VIEW_TYPE)).toHaveLength(1));
  const [leaf] = context.workspace.getLeavesOfType(MAP_VIEW_TYPE);
  document.body.append(leaf!.containerEl);
  return leaf!;
}

describe('Karte', () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
    localStorage.removeItem(MINI_MAP_CLOSED_KEY);
  });

  it('zeigt, womit die offene Notiz verbunden ist, ohne Bilder', async () => {
    await openMap(await setup());

    await vi.waitFor(() => expect(names()).toEqual(['Myzel', 'Hyphen', 'Substrat']));
    expect(document.querySelector('.mycel-map-heading small')?.textContent).toBe(
      'Mit 2 Dateien verbunden',
    );
  });

  it('rückt einen Knoten in die Mitte, und „Zurück“ führt wieder hin', async () => {
    const leaf = await openMap(await setup());
    await vi.waitFor(() => expect(names()).toHaveLength(3));

    click('.mycel-map-name', 'Hyphen');
    await vi.waitFor(() => expect(names()).toEqual(['Hyphen', 'Myzel', 'Substrat', 'Zellwand']));
    expect(leaf.view?.getState()).toEqual({ center: 'Hyphen.md' });

    click('.mycel-map-back', 'Zurück');
    await vi.waitFor(() => expect(names()[0]).toBe('Myzel'));
    expect(document.querySelector('.mycel-map-back')).toBeNull();
  });

  it('klappt weitere Verbindungen eines Knotens aus oder alle auf einmal', async () => {
    await openMap(await setup());
    await vi.waitFor(() => expect(names()).toHaveLength(3));

    click('.mycel-map-expand', '+1');
    await vi.waitFor(() => expect(names()).toContain('Zellwand'));

    click('.mycel-map-depth button', 'Direkt verbunden');
    await vi.waitFor(() => expect(names()).not.toContain('Zellwand'));
    click('.mycel-map-depth button', 'Einen Schritt weiter');
    await vi.waitFor(() => expect(names()).toContain('Zellwand'));
  });

  it('öffnet mit Strg einen Knoten und mit „Öffnen“ die Mitte', async () => {
    const context = await setup();
    await openMap(context);
    await vi.waitFor(() => expect(names()).toHaveLength(3));

    click('.mycel-map-name', 'Substrat', { ctrlKey: true });
    await vi.waitFor(() => expect(context.workspace.getActiveFile()).toBe('Substrat.md'));
    click('.mycel-map-open', 'Öffnen');
    await vi.waitFor(() => expect(context.workspace.getActiveFile()).toBe('Myzel.md'));
  });

  it('folgt der offenen Notiz und erklärt, wenn nichts verbunden ist', async () => {
    const context = await setup();
    await openMap(context);
    await vi.waitFor(() => expect(names()[0]).toBe('Myzel'));

    context.lastActiveFile.set('Allein.md');
    await vi.waitFor(() => expect(names()).toEqual(['Allein']));
    expect(document.querySelector('.mycel-map-lonely')?.textContent).toContain('[[');
  });

  it('bleibt nach dem Löschen der Mitte nicht leer, und ohne Notiz sagt sie, was fehlt', async () => {
    const context = await setup();
    await openMap(context);
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    click('.mycel-map-name', 'Hyphen');
    await vi.waitFor(() => expect(names()[0]).toBe('Hyphen'));

    await context.vault.trash(context.vault.getFile('Hyphen.md')!);
    await vi.waitFor(() => expect(names()[0]).toBe('Myzel'));

    await context.vault.trash(context.vault.getFile('Myzel.md')!);
    await vi.waitFor(() => expect(document.querySelector('.mycel-map-empty')).not.toBeNull());
  });

  it('verbindet Skript und Mitschrift desselben Termins gepunktet', async () => {
    await openMap(
      await setup({
        'Uni/Pilze/Skripte/Pilze_01.pdf': '',
        'Uni/Pilze/Vorlesungen/1. Vorlesung.md': '',
        'Uni/Pilze/Termine.md': '| Termin | Datum |\n| --- | --- |\n| 1 | 2026-10-01 |',
        'Myzel.md': '[[1. Vorlesung]]',
      }),
    );
    await vi.waitFor(() => expect(names()).toHaveLength(2));
    click('.mycel-map-depth button', 'Einen Schritt weiter');

    await vi.waitFor(() => expect(names().join()).toContain('Pilze_\u200b01'));
    expect(document.querySelectorAll('.mycel-map-thread.mod-lesson')).toHaveLength(1);
  });

  it('gehört zur neuen Oberfläche und bekommt nur dort Strg+G', async () => {
    const { workbench, disposables } = await setup(NOTES, 'classic');
    const keys = (id: string) => workbench.commands.hotkeysOf(id);
    const isEnabled = () =>
      workbench.commands.listEnabled().some((command) => command.id === OPEN_MAP_COMMAND);
    expect(isEnabled()).toBe(false);
    expect(keys(OPEN_MAP_COMMAND)).toEqual([]);

    await workbench.appearance.setDesign('mycel');
    await vi.waitFor(() =>
      expect(keys(OPEN_MAP_COMMAND)).toEqual([{ modifiers: ['Mod'], key: 'G' }]),
    );
    expect(isEnabled()).toBe(true);
    disposables.dispose();
    expect(keys(OPEN_MAP_COMMAND)).toEqual([]);
  });
});

describe('MiniMap', () => {
  afterEach(() => localStorage.removeItem(MINI_MAP_CLOSED_KEY));

  async function render(context: Awaited<ReturnType<typeof setup>>) {
    const fixture = TestBed.createComponent(MiniMap);
    const element = fixture.nativeElement as HTMLElement;
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(element.textContent).toContain('Verbunden mit');
    });
    return { fixture, element, ...context };
  }

  it('zählt die Verbindungen und führt zur Karte', async () => {
    const { element, workspace } = await render(await setup());
    expect(element.querySelector('.tree-item-flair')?.textContent).toBe('2');

    element.querySelector<HTMLElement>('.mycel-mini-map-open')?.click();
    await vi.waitFor(() => expect(workspace.getLeavesOfType(MAP_VIEW_TYPE)).toHaveLength(1));
  });

  it('merkt sich, dass sie zugeklappt ist', async () => {
    const { fixture, element } = await render(await setup());
    const toggle = element.querySelector<HTMLElement>('.mycel-mini-map-toggle');

    toggle?.click();
    await fixture.whenStable();
    expect(element.querySelector('.mycel-mini-map')).toBeNull();
    expect(localStorage.getItem(MINI_MAP_CLOSED_KEY)).toBe('true');
  });

  it('fehlt ganz, wenn die Datei mit nichts verbunden ist', async () => {
    const context = await setup();
    const { fixture, element } = await render(context);
    context.lastActiveFile.set('Allein.md');
    await fixture.whenStable();
    expect(element.textContent?.trim()).toBe('');
  });
});
