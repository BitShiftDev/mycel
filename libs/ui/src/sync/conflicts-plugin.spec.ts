import { ApplicationRef, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  DisposableGroup,
  MARKDOWN_VIEW_TYPE,
  MarkdownView,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { conflictsPlugin, SHOW_CONFLICTS_COMMAND } from './conflicts-plugin';
import { CONFLICTS_VIEW_TYPE, showConflicts } from './show-conflicts';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

const COPY = 'Ordner/Notiz (Konflikt, Handy, 2026-12-22).md';
const IMAGE = 'Bild (Konflikt, PC, 2026-12-21).png';

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const statusBarEl = document.createElement('div');
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl,
  });
  workbench.views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault));
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  conflictsPlugin.load({
    info: { name: 'Test', root: '/test', resourceBase: 'mycel-file://test/' },
    workbench,
    vault,
    metadataCache: new MetadataCache(vault, { parser: { parse: async () => ({}) } }),
    search: null,
    injector: TestBed.inject(EnvironmentInjector),
    disposables: new DisposableGroup(),
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  document.body.append(workspace.getLeaf().containerEl);
  await conflictsPlugin.onLayoutReady?.(workspace);
  const status = () => statusBarEl.querySelector<HTMLElement>('.plugin-conflicts')!;
  return { adapter, vault, workbench, workspace, status };
}

async function settle() {
  for (let i = 0; i < 8; i++) {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.inject(ApplicationRef).tick();
  }
}

/** Ohne Shell hängt nur der erste Tab im Dokument, die Ansicht hier von Hand. */
async function attach(workspace: Workspace) {
  await vi.waitFor(() => expect(workspace.getLeavesOfType(CONFLICTS_VIEW_TYPE)).toHaveLength(1));
  document.body.append(workspace.getLeavesOfType(CONFLICTS_VIEW_TYPE)[0]!.containerEl);
  await vi.waitFor(() => expect(pane()).not.toBeNull());
  await settle();
}

const pane = () => document.querySelector<HTMLElement>('.mycel-conflicts')!;
async function press(label: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (el) => el.textContent?.trim() === label,
  );
  if (!button) throw new Error(`Knopf „${label}“ fehlt.`);
  button.click();
  await settle();
}
const texts = (selector: string) =>
  [...pane().querySelectorAll(selector)].map((el) => el.textContent?.replace(/\s+/g, ' ').trim());

describe('conflictsPlugin', () => {
  it('zählt offene Konflikte in der Statusleiste', async () => {
    const { vault, status } = await setup({ 'Ordner/Notiz.md': 'a', [COPY]: 'b', [IMAGE]: '' });
    expect(status().textContent).toBe('2 Konflikte');
    await vault.trash(vault.getFile(IMAGE)!);
    await settle();
    expect(status().textContent).toBe('1 Konflikt');
    await vault.trash(vault.getFile(COPY)!);
    await settle();
    expect(status().hidden).toBe(true);
  });

  it('zeigt beide Fassungen und übernimmt einzelne Stellen, auch zurück', async () => {
    const { adapter, workspace, workbench } = await setup({
      'Ordner/Notiz.md': 'Kopf\nmeins\nMitte\nEnde',
      [COPY]: 'Kopf\nfremd\nMitte\nEnde\nneu',
    });
    workbench.commands.execute(SHOW_CONFLICTS_COMMAND);
    await attach(workspace);
    expect(texts('h3')).toEqual(['Meine Fassung', 'Andere Fassung (Handy, 22.12.2026)']);
    expect(texts('.mod-mine')).toEqual(['meins', 'Hier steht nichts.']);

    await press('Unter meine setzen');
    expect(await adapter.read('Ordner/Notiz.md')).toBe('Kopf\nmeins\nfremd\nMitte\nEnde');
    await press('Rückgängig');
    expect(await adapter.read('Ordner/Notiz.md')).toBe('Kopf\nmeins\nMitte\nEnde');
    await press('Stelle übernehmen');
    await press('Stelle übernehmen');
    expect(await adapter.read('Ordner/Notiz.md')).toBe(await adapter.read(COPY));
    expect(pane().textContent).toContain('Beide Fassungen sind gleich.');
    await press('Kopie entfernen');
    expect(await adapter.stat(COPY)).toBeNull();
    expect(pane().textContent).toContain('Keine offenen Konflikte.');
    expect(workspace.getLeavesOfType(CONFLICTS_VIEW_TYPE)).toHaveLength(1);
  });

  it('ersetzt auch Ungespeichertes im offenen Editor und nimmt es zurück', async () => {
    const { adapter, workspace } = await setup({ 'Ordner/Notiz.md': 'meins', [COPY]: 'fremd' });
    const view = (await workspace.openFile('Ordner/Notiz.md')).view as MarkdownView;
    view.setViewData('meins, länger');
    await showConflicts(workspace, COPY);
    await attach(workspace);
    await press('Andere Fassung nehmen');
    expect(await adapter.read('Ordner/Notiz.md')).toBe('fremd');
    expect(await adapter.stat(COPY)).toBeNull();
    await press('Rückgängig');
    expect(await adapter.read('Ordner/Notiz.md')).toBe('meins, länger');
    expect(await adapter.read(COPY)).toBe('fremd');
  });

  it('tauscht Bilder als Ganzes und behält auf Wunsch beide', async () => {
    const { adapter, vault, workspace } = await setup({ 'Bild.png': 'meins', [IMAGE]: 'fremd' });
    await showConflicts(workspace, IMAGE);
    await attach(workspace);
    expect(pane().querySelectorAll('img')).toHaveLength(2);
    await press('Beide behalten');
    expect(await adapter.read('Bild (PC, 2026-12-21).png')).toBe('fremd');
    expect(pane().textContent).toContain('Keine offenen Konflikte.');
    await press('Rückgängig');
    await press('Andere Fassung nehmen');
    expect(await adapter.read('Bild.png')).toBe('fremd');
    expect(vault.files()).toHaveLength(1);
  });

  it('kennt auch Konflikte bei Einstellungen und tauscht sie nur als Ganzes', async () => {
    const file = '.mycel/hotkeys.json';
    const copy = '.mycel/hotkeys (Konflikt, Handy, 2026-12-22).json';
    const { adapter, workspace, status } = await setup({ [file]: '{"a":1}', [copy]: '{"a":2}' });
    await vi.waitFor(() => expect(status().textContent).toBe('1 Konflikt'));
    await showConflicts(workspace, copy);
    await attach(workspace);
    await vi.waitFor(() => expect(texts('.mod-theirs')).toEqual(['{"a":2}']));
    expect(texts('.mycel-conflicts-actions button')).toEqual([
      'Meine Fassung behalten',
      'Andere Fassung nehmen',
    ]);
    await press('Andere Fassung nehmen');
    await vi.waitFor(() => expect(status().hidden).toBe(true));
    expect(await adapter.read(file)).toBe('{"a":2}');
    expect(await adapter.stat(copy)).toBeNull();
    await press('Rückgängig');
    await vi.waitFor(() => expect(status().textContent).toBe('1 Konflikt'));
    expect(await adapter.read(file)).toBe('{"a":1}');
    await press('Meine Fassung behalten');
    await vi.waitFor(() => expect(status().hidden).toBe(true));
    expect(await adapter.read(file)).toBe('{"a":1}');
  });

  it('zeigt eine Kopie auch, wenn das Original fehlt', async () => {
    const { workspace } = await setup({ [COPY]: 'fremd' });
    await showConflicts(workspace, null);
    await attach(workspace);
    expect(pane().textContent).toContain('gibt es nicht mehr');
    expect(pane().textContent).not.toContain('Andere Fassung nehmen');
  });
});
