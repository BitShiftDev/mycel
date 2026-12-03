// @vitest-environment jsdom
import {
  BaseView,
  MemoryVaultAdapter,
  Workbench,
  Workspace as WorkspaceRuntime,
  type WorkspaceLeaf as LeafRuntime,
} from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { Plugin } from '../api/plugin';
import { TFile } from '../vault/files';
import { InternalView } from './internal-view';
import { FileView, ItemView, type ViewStateResult } from './view';
import { WorkspaceItem, WorkspaceRoot, WorkspaceWindow } from './workspace-items';
import { WorkspaceLeaf } from './workspace-leaf';

/** Eine eigene View von Mycel, wie der Editor: zeigt eine Datei aus dem Zustand. */
class NoteView extends BaseView {
  file = '';

  getViewType(): string {
    return 'note';
  }

  getDisplayText(): string {
    return this.file;
  }

  override getState(): Record<string, unknown> {
    return { file: this.file };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    this.file = String(state['file'] ?? '');
  }
}

/** Plugin-View wie aus dem offiziellen Beispiel, mit Protokoll ihres Lebenszyklus. */
class CounterView extends ItemView {
  log: string[] = [];
  count = 0;

  getViewType(): string {
    return 'counter';
  }

  getDisplayText(): string {
    return `Zähler ${this.count}`;
  }

  override getState(): Record<string, unknown> {
    return { count: this.count };
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    this.count = Number((state as { count?: number }).count ?? 0);
    this.log.push(`state ${this.count}`);
    await super.setState(state, result);
  }

  override onload(): void {
    this.log.push('load');
  }

  protected override async onOpen(): Promise<void> {
    this.log.push('open');
    const p = this.contentEl.ownerDocument.createElement('p');
    p.textContent = 'Hallo';
    this.contentEl.append(p);
  }

  protected override async onClose(): Promise<void> {
    this.log.push('close');
  }

  override onunload(): void {
    this.log.push('unload');
  }
}

/** Datei-View eines Plugins für eine eigene Endung, etwa wie bei Kanban oder Excalidraw. */
class SketchView extends FileView {
  loaded: string[] = [];

  getViewType(): string {
    return 'sketch';
  }

  override async onLoadFile(file: TFile): Promise<void> {
    this.loaded.push(`+${file.path}`);
  }

  override async onUnloadFile(file: TFile): Promise<void> {
    this.loaded.push(`-${file.path}`);
  }
}

class TestPlugin extends Plugin {}

const MANIFEST = {
  id: 'test',
  name: 'Test',
  author: '',
  version: '1.0.0',
  minAppVersion: '1.0.0',
  description: '',
};

async function setup() {
  document.body.innerHTML = '<div class="workspace"></div>';
  const adapter = new MemoryVaultAdapter({
    'Eins.md': '[[Zwei]]',
    'Zwei.md': '# Zwei',
    'Bild.sketch': '{}',
    'Plan.sketch': '{}',
  });
  const model = new VaultModel(adapter, { name: 'Test' });
  await model.load();
  const index = new MetadataIndex(model, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await index.initialize();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  workbench.views.register('note', (leaf: LeafRuntime) => new NoteView(leaf));
  workbench.views.registerExtensions(['md'], 'note');
  const runtime = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const app = new App(workbench, { vault: model, metadataCache: index, workspace: runtime });
  const plugin = new TestPlugin(app, MANIFEST);
  plugin.load();
  return { app, plugin, runtime, workspace: app.workspace, vault: app.vault, workbench };
}

describe('Workspace', () => {
  it('runs layout-ready callbacks once the host marks the layout ready', async () => {
    const { workspace } = await setup();
    const early = vi.fn();
    workspace.onLayoutReady(early);
    expect(workspace.layoutReady).toBe(false);
    expect(early).not.toHaveBeenCalled();

    workspace.markLayoutReady();
    expect(early).toHaveBeenCalledOnce();
    const late = vi.fn();
    workspace.onLayoutReady(late);
    expect(late).toHaveBeenCalledOnce();
  });

  it('wraps every runtime leaf exactly once', async () => {
    const { workspace } = await setup();
    const leaf = workspace.getLeaf();
    expect(leaf).toBeInstanceOf(WorkspaceLeaf);
    expect(workspace.getLeafById(leaf.id)).toBe(leaf);
    const all: WorkspaceLeaf[] = [];
    workspace.iterateAllLeaves((item) => all.push(item));
    expect(all).toContain(leaf);
    expect(workspace.containerEl.classList.contains('workspace')).toBe(true);
  });

  it('opens files, reports the active file and fires file-open', async () => {
    const { workspace, vault } = await setup();
    const opened = vi.fn();
    workspace.on('file-open', opened);
    const file = vault.getFileByPath('Eins.md')!;

    const leaf = workspace.getLeaf();
    await leaf.openFile(file);
    expect(workspace.getActiveFile()).toBe(file);
    expect(workspace.activeLeaf).toBe(leaf);
    expect(opened).toHaveBeenLastCalledWith(file);
    expect(leaf.getViewState()).toEqual({ type: 'note', state: { file: 'Eins.md' } });
    expect(leaf.view).toBeInstanceOf(InternalView);
    expect((leaf.view as InternalView).file).toBe(file);
    expect(workspace.getLastOpenFiles()).toEqual(['Eins.md']);
  });

  it('reports the active file view and ignores state for closed tabs', async () => {
    const { workspace, vault } = await setup();
    expect(workspace.getActiveFileView()).toBeNull();
    workspace.iterateCodeMirrors(() => {
      throw new Error('Es gibt keine Editoren von CodeMirror 5.');
    });
    const leaf = workspace.getLeaf();
    await leaf.openFile(vault.getFileByPath('Eins.md')!);
    expect(workspace.getActiveFileView()).toBe(leaf.view);

    leaf.detach();
    await expect(
      leaf.setViewState({ type: 'note', state: { file: 'Zwei.md' } }),
    ).resolves.toBeUndefined();
  });

  it('tells which root a leaf lives in and collapses the side docks', async () => {
    const { workspace, runtime } = await setup();
    const main = workspace.getLeaf();
    const left = workspace.getLeftLeaf(false);
    const right = workspace.getRightLeaf(true);
    expect(main.getRoot()).toBe(workspace.rootSplit);
    expect(main.getRoot()).toBeInstanceOf(WorkspaceRoot);
    expect(left.getRoot()).toBe(workspace.leftSplit);
    expect(right.getRoot()).toBe(workspace.rightSplit);
    expect(left.getContainer()).toBe(workspace.rootSplit);
    expect(main.getContainer().doc).toBe(document);
    expect(main).toBeInstanceOf(WorkspaceItem);

    workspace.leftSplit.collapse();
    expect(runtime.layout.left.collapsed).toBe(true);
    expect(workspace.leftSplit.collapsed).toBe(true);
    workspace.leftSplit.toggle();
    expect(workspace.leftSplit.collapsed).toBe(false);

    runtime.layout.moveLeafToWindow(runtime.layout.getLeafById(main.id)!);
    expect(main.getRoot()).toBeInstanceOf(WorkspaceWindow);
    expect(workspace.floatingSplit.children).toEqual([main.getRoot()]);
    expect(main.getContainer()).toBe(main.getRoot());
  });

  it('does not fire layout-change when a plugin updates a header in its listener', async () => {
    const { workspace } = await setup();
    const leaf = workspace.getLeaf();
    // Wie Day Planner: Titel im `layout-change`-Listener auffrischen darf keine Schleife geben.
    const listener = vi.fn(() => leaf.updateHeader());
    workspace.on('layout-change', listener);
    workspace.leftSplit.collapse();
    expect(listener).toHaveBeenCalledOnce();
  });

  it('opens link text through the link resolution of the index', async () => {
    const { workspace, vault } = await setup();
    await workspace.openLinkText('Zwei', 'Eins.md');
    expect(workspace.getActiveFile()).toBe(vault.getFileByPath('Zwei.md'));
    await workspace.openLinkText('Neu', 'Eins.md', 'tab');
    expect(vault.getFileByPath('Neu.md')).toBeInstanceOf(TFile);
  });

  it('creates side leaves and finds them by type', async () => {
    const { workspace } = await setup();
    const leaf = await workspace.ensureSideLeaf('note', 'right', { state: { file: 'Zwei.md' } });
    expect(workspace.getLeavesOfType('note')).toEqual([leaf]);
    expect(await workspace.ensureSideLeaf('note', 'right')).toBe(leaf);
    workspace.detachLeavesOfType('note');
    expect(workspace.getLeavesOfType('note')).toEqual([]);
  });
});

describe('Plugin views', () => {
  it('registers a view type and runs its lifecycle', async () => {
    const { plugin, workspace } = await setup();
    let created: CounterView | null = null;
    plugin.registerView('counter', (leaf) => (created = new CounterView(leaf)));

    const leaf = workspace.getRightLeaf(false);
    await leaf.setViewState({ type: 'counter', state: { count: 3 }, active: true });
    const view = created as CounterView | null;
    expect(leaf.view).toBe(view);
    expect(view?.app).toBe(plugin.app);
    expect(view?.log).toEqual(['load', 'open', 'state 3']);
    expect(view?.containerEl.dataset['type']).toBe('counter');
    expect(view?.containerEl.querySelector('.view-header-title')?.textContent).toBe('Zähler 3');
    expect(view?.contentEl.textContent).toBe('Hallo');
    expect(workspace.getActiveViewOfType(CounterView)).toBe(view);
    expect(leaf.getViewState()).toEqual({ type: 'counter', state: { count: 3 } });

    leaf.detach();
    await vi.waitFor(() => expect(view?.log.slice(-2)).toEqual(['close', 'unload']));
  });

  it('adds header actions with icons', async () => {
    const { plugin, workspace } = await setup();
    plugin.registerView('counter', (leaf) => new CounterView(leaf));
    const leaf = workspace.getLeaf();
    await leaf.setViewState({ type: 'counter' });
    const view = leaf.view as CounterView;
    const onClick = vi.fn();
    const button = view.addAction('dice', 'Würfeln', onClick);
    button.click();
    expect(onClick).toHaveBeenCalledOnce();
    expect(button.getAttribute('aria-label')).toBe('Würfeln');
    expect(button.parentElement?.classList.contains('view-actions')).toBe(true);
  });

  it('opens registered extensions in file views and switches files', async () => {
    const { plugin, workspace, vault } = await setup();
    plugin.registerView('sketch', (leaf) => new SketchView(leaf));
    plugin.registerExtensions(['sketch'], 'sketch');

    const leaf = workspace.getLeaf();
    await leaf.openFile(vault.getFileByPath('Bild.sketch')!);
    const view = leaf.view as SketchView;
    expect(view).toBeInstanceOf(SketchView);
    expect(view.getDisplayText()).toBe('Bild');
    await leaf.openFile(vault.getFileByPath('Plan.sketch')!);
    expect(leaf.view).toBe(view);
    expect(view.loaded).toEqual(['+Bild.sketch', '-Bild.sketch', '+Plan.sketch']);
    expect(view.getState()).toEqual({ file: 'Plan.sketch' });

    await vault.rename(view.file!, 'Ordner/Skizze.sketch');
    expect(view.containerEl.querySelector('.view-header-title')?.textContent).toBe('Skizze');
  });

  it('unregisters views when the plugin unloads', async () => {
    const { plugin, workspace, workbench } = await setup();
    plugin.registerView('counter', (leaf) => new CounterView(leaf));
    plugin.registerExtensions(['zahl'], 'counter');
    await workspace.getLeaf().setViewState({ type: 'counter' });
    plugin.unload();
    expect(workbench.views.get('counter')).toBeNull();
    expect(workbench.views.typeForExtension('zahl')).toBeNull();
  });

  it('pushes the view scope while the view has focus', async () => {
    const { plugin, workspace, workbench } = await setup();
    plugin.registerView('counter', (leaf) => new CounterView(leaf));
    const leaf = workspace.getLeaf();
    await leaf.setViewState({ type: 'counter' });
    const view = leaf.view as CounterView;
    const { Scope } = await import('@mycel/api-v2');
    view.scope = new Scope(workbench.keymap.rootScope);
    const pushScope = vi.spyOn(workbench.keymap, 'pushScope');
    const popScope = vi.spyOn(workbench.keymap, 'popScope');

    view.contentEl.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(pushScope).toHaveBeenCalledWith(view.scope);
    view.contentEl.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(popScope).toHaveBeenCalledWith(view.scope);
  });

  it('tracks pinning on the leaf', async () => {
    const { workspace } = await setup();
    const leaf = workspace.getLeaf();
    const changed = vi.fn();
    leaf.on('pinned-change', changed);
    leaf.togglePinned();
    expect(changed).toHaveBeenCalledWith(true);
    expect(leaf.getViewState().pinned).toBe(true);
  });

  it('routes hover-link through the page preview channel to every listener', async () => {
    const { workspace, workbench } = await setup();
    const seen: string[] = [];
    workbench.hoverLinks.on((event) => seen.push(`app ${event.linktext}`));
    workspace.on('hover-link', (event) =>
      seen.push(`plugin ${(event as { linktext: string }).linktext}`),
    );
    workspace.trigger('hover-link', {
      event: new MouseEvent('mouseover'),
      source: 'mein-plugin',
      hoverParent: { hoverPopover: null },
      targetEl: null,
      linktext: 'Ziel',
    });
    workbench.hoverLinks.trigger({
      event: new MouseEvent('mouseover'),
      source: 'preview',
      hoverParent: { hoverPopover: null },
      targetEl: null,
      linktext: 'Andere',
    });
    // Jedes Ereignis genau einmal je Seite, egal woher es kommt.
    expect(seen.sort()).toEqual(['app Andere', 'app Ziel', 'plugin Andere', 'plugin Ziel']);
  });

  it('registers hover link sources until the plugin unloads', async () => {
    const { plugin, workbench } = await setup();
    plugin.registerHoverLinkSource('mein-plugin', { display: 'Mein Plugin', defaultMod: true });
    expect(workbench.hoverLinks.getSource('mein-plugin')?.defaultMod).toBe(true);
    plugin.unload();
    expect(workbench.hoverLinks.getSource('mein-plugin')).toBeNull();
  });
});
