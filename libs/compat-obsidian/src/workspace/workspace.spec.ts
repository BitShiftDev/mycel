// @vitest-environment jsdom
import {
  BaseView,
  FILE_EXPLORER_VIEW_TYPE,
  FileActions,
  FileExplorerView as FileExplorerRuntime,
  FileOperations,
  MemoryVaultAdapter,
  Menu as MenuRuntime,
  Workbench,
  Workspace as WorkspaceRuntime,
  type WorkspaceLeaf as LeafRuntime,
} from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import type { CanvasViews } from '../api/plugins';
import { MarkdownRenderer } from '../api/markdown';
import { Plugin } from '../api/plugin';
import type { Tasks } from '../api/tasks';
import { entryOf, TFile } from '../vault/files';
import { Menu } from '../ui/menu';
import type { createEmbeddedCanvas } from './embedded-canvas';
import { FileExplorerView } from './file-explorer-view';
import { InternalView } from './internal-view';
import { FileView, ItemView, type ViewStateResult } from './view';
import {
  WorkspaceItem,
  WorkspaceRoot,
  WorkspaceSplit,
  WorkspaceTabs,
  WorkspaceWindow,
} from './workspace-items';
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
  return {
    app,
    plugin,
    runtime,
    workspace: app.workspace,
    vault: app.vault,
    model,
    index,
    workbench,
  };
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

  it('builds loose splits with loose leaves for plugins that embed views', async () => {
    const { app, plugin, workspace } = await setup();
    plugin.registerView('counter', (leaf) => new CounterView(leaf));
    const Split = WorkspaceSplit as unknown as new (
      source: unknown,
      direction: string,
    ) => WorkspaceSplit;
    const split = new Split(workspace, 'vertical');
    const leaf = new WorkspaceLeaf(app);
    split.insertChild(0, leaf);

    await leaf.setViewState({ type: 'counter', state: { count: 3 }, active: true });

    expect(split.containerEl.classList.contains('workspace-split')).toBe(true);
    expect(split.containerEl.contains(leaf.containerEl)).toBe(true);
    expect(leaf.view).toBeInstanceOf(CounterView);
    expect(leaf.getRoot()).toBe(workspace.rootSplit);
    expect(workspace.getLeavesOfType('counter')).toEqual([]);

    leaf.detach();
    expect(split.children).toEqual([]);
  });

  it('embeds files through the canvas internals', async () => {
    const { app } = await setup();
    const views = app.internalPlugins.plugins['canvas']!.views! as CanvasViews;
    const { canvas } = views.canvas(new WorkspaceLeaf(app)) as ReturnType<
      typeof createEmbeddedCanvas
    >;
    const node = canvas.createFileNode({
      file: app.vault.getFileByPath('Zwei.md')!,
      subpath: '#Zwei',
    });
    document.body.append(node.containerEl);
    const render = vi.spyOn(MarkdownRenderer, 'render').mockResolvedValue();

    node.render();
    expect(render).toHaveBeenCalledWith(
      app,
      '![[Zwei.md#Zwei]]',
      node.contentEl,
      '',
      expect.anything(),
    );

    canvas.removeNode(node);
    expect(node.containerEl.isConnected).toBe(false);
    render.mockRestore();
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

  it('fires active-leaf-change when the active tab shows another file, but not for its state', async () => {
    const { workspace, vault } = await setup();
    const leaf = workspace.getLeaf();
    await leaf.openFile(vault.getFileByPath('Eins.md')!);
    const seen: unknown[] = [];
    workspace.on('active-leaf-change', (active) => {
      seen.push([active === leaf, ((active as WorkspaceLeaf).view as InternalView).file?.path]);
    });

    await leaf.openFile(vault.getFileByPath('Zwei.md')!);
    expect(seen).toEqual([[true, 'Zwei.md']]);
    await leaf.setViewState({ ...leaf.getViewState() });
    expect(seen).toHaveLength(1);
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

  it('expands a collapsed side dock only for a view the user just asked for', async () => {
    const { plugin, workspace } = await setup();
    plugin.registerView('counter', (leaf) => new CounterView(leaf));
    const activation = { isActive: false };
    vi.stubGlobal('navigator', { ...navigator, userActivation: activation });
    workspace.rightSplit.collapse();

    await workspace.getRightLeaf(false).setViewState({ type: 'counter', active: true });
    expect(workspace.rightSplit.collapsed).toBe(true);

    activation.isActive = true;
    await workspace.getRightLeaf(false).setViewState({ type: 'counter', active: true });
    expect(workspace.rightSplit.collapsed).toBe(false);
    vi.unstubAllGlobals();
  });

  it('finds the main area between the side docks as the root container', async () => {
    const { workspace } = await setup();
    const workspaceEl = document.querySelector<HTMLElement>('.workspace')!;
    expect(workspace.rootSplit.containerEl).toBe(workspaceEl);

    const main = document.createElement('div');
    main.className = 'workspace-split mod-root';
    workspaceEl.append(main);
    expect(workspace.getLeaf().getContainer().containerEl).toBe(main);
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

  it('exposes the layout as a tree with children and parents', async () => {
    const { workspace, runtime } = await setup();
    const main = workspace.getLeaf();
    const left = workspace.getLeftLeaf(false);

    // Seitenleisten bestehen aus Tab-Gruppen, jede mit ihren Tabs (make.md liest so den Dateibaum).
    const tabs = left.parent;
    expect(tabs).toBeInstanceOf(WorkspaceTabs);
    expect(workspace.leftSplit.children).toContain(tabs);
    expect(tabs.children).toContain(left);
    expect(tabs.parent).toBe(workspace.leftSplit);
    expect(workspace.leftSplit.parent).toBeNull();
    expect(tabs.getRoot()).toBe(workspace.leftSplit);
    expect(tabs.getContainer()).toBe(workspace.rootSplit);

    // Der Hauptbereich, auch mit innerer Teilung.
    const split = runtime.layout.splitLeaf(runtime.layout.getLeafById(main.id)!, 'horizontal');
    const sibling = workspace.getLeafById(split.id)!;
    expect(sibling.parent).not.toBe(main.parent);
    const inner = main.parent.parent;
    expect(inner).toBeInstanceOf(WorkspaceSplit);
    expect(inner.children).toEqual([main.parent, sibling.parent]);
    expect(main.parent.parent).toBe(sibling.parent.parent);
    expect(inner.getRoot()).toBe(workspace.rootSplit);
    expect(workspace.rootSplit.children.length).toBeGreaterThan(0);

    // Dieselbe Hülle bei jedem Zugriff; eine Änderung am Layout zeigt sich sofort.
    expect(main.parent).toBe(main.parent);
    main.detach();
    expect(runtime.layout.getLeafById(main.id)).toBeNull();
  });

  it('gives loose leaves no parent until a plugin puts them in a split', async () => {
    const { app, workspace } = await setup();
    const leaf = new WorkspaceLeaf(app);
    expect(leaf.parent).toBeNull();
    const split = new WorkspaceSplit(workspace, 'vertical');
    split.insertChild(0, leaf);
    expect(leaf.parent).toBe(split);
    expect(split.children).toEqual([leaf]);
    expect(() => workspace.createLeafInParent(workspace.leftSplit, 0)).toThrow();
  });

  it('zieht einen Tab in eine freie Teilung und zurück (Hover Editor)', async () => {
    const { workspace, runtime } = await setup();
    const stay = workspace.getLeaf();
    const leaf = workspace.getLeaf('tab');
    await leaf.setViewState({ type: 'note', state: { file: 'Eins.md' } });
    const { view } = leaf;
    const popover = new WorkspaceSplit(workspace, 'vertical');

    expect(leaf.parentSplit).toBe(leaf.parent);
    (leaf.parentSplit as WorkspaceTabs).removeChild(leaf);
    expect(leaf.parentSplit).toBeNull();
    popover.insertChild(0, leaf);
    expect(popover.containerEl.contains(leaf.containerEl)).toBe(true);
    expect(leaf.view).toBe(view);

    (leaf.parentSplit as WorkspaceSplit).removeChild(leaf);
    (stay.parentSplit as WorkspaceTabs).insertChild(-1, leaf);
    expect((stay.parent as WorkspaceTabs).children).toEqual([stay, leaf]);
    expect(leaf.view).toBe(view);
    workspace.setActiveLeaf(leaf);
    expect(runtime.activeLeaf?.id).toBe(leaf.id);
    // Innerhalb des Layouts verschiebt `insertChild` nur.
    (stay.parent as WorkspaceTabs).insertChild(0, leaf);
    expect((stay.parent as WorkspaceTabs).children).toEqual([leaf, stay]);
  });

  it('nennt einen Tab verzögert, solange seine neue View fehlt (Media Extended)', async () => {
    const { workspace } = await setup();
    const leaf = workspace.getLeaf();
    await leaf.loadIfDeferred();
    expect(leaf.isDeferred).toBe(false);
    const opened = leaf.setViewState({ type: 'note', state: { file: 'Eins.md' } });
    expect(workspace.getLeavesOfType('note')).toEqual([leaf]);
    expect(leaf.isDeferred).toBe(true);
    await opened;
    expect(leaf.isDeferred).toBe(false);
  });

  it('führt die zuletzt geöffneten Dateien als eine Liste (Another Quick Switcher)', async () => {
    const { workspace } = await setup();
    const { lastOpenFiles } = workspace.recentFileTracker;
    await workspace.openLinkText('Eins', '');
    await workspace.openLinkText('Zwei', '');
    expect(lastOpenFiles).toEqual(['Zwei.md', 'Eins.md']);
    expect(workspace.getRecentFiles({ maxCount: 1 })).toEqual(['Zwei.md']);
    lastOpenFiles.length = 0;
    expect(workspace.getLastOpenFiles()).toEqual([]);
  });

  it('geht mit iterateLeaves die Tabs unter einem Knoten durch, in beiden Reihenfolgen', async () => {
    const { workspace } = await setup();
    const first = workspace.getLeaf();
    const second = workspace.getLeaf('split');
    const seen: WorkspaceLeaf[] = [];
    expect(workspace.iterateLeaves(workspace.rootSplit, (leaf) => void seen.push(leaf))).toBe(
      false,
    );
    expect(seen).toEqual([first, second]);
    // Wie Hover Editor: erst die Funktion, `true` hält an.
    const stopped: WorkspaceLeaf[] = [];
    const found = workspace.iterateLeaves((leaf) => {
      stopped.push(leaf);
      return true;
    }, workspace.rootSplit);
    expect(found).toBe(true);
    expect(stopped).toEqual([first]);
  });

  it('zählt in iterateLeaves auch freie Teilungen von Plugins', async () => {
    const { app, workspace } = await setup();
    const split = new WorkspaceSplit(workspace, 'vertical');
    const leaf = new WorkspaceLeaf(app);
    split.insertChild(0, leaf);
    const seen: WorkspaceLeaf[] = [];
    workspace.iterateLeaves((item) => void seen.push(item), split);
    expect(seen).toEqual([leaf]);
    expect(workspace.iterateLeaves(leaf, () => true)).toBe(true);
    expect(workspace.iterateLeaves(null as never, () => true)).toBe(false);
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
    await vi.waitFor(() => expect(view?.log.slice(-2)).toEqual(['unload', 'close']));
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
    expect(button.parentElement).toBe(view.actionsEl);
  });

  it('exposes the header elements plugins patch into', async () => {
    const { plugin, workspace } = await setup();
    plugin.registerView('counter', (leaf) => new CounterView(leaf));
    const leaf = workspace.getLeaf();
    await leaf.setViewState({ type: 'counter' });
    const view = leaf.view as CounterView;
    expect(view.headerEl.classList.contains('view-header')).toBe(true);
    expect(view.headerEl.parentElement).toBe(view.containerEl);
    expect(view.titleContainerEl.parentElement).toBe(view.headerEl);
    expect(view.titleEl.parentElement).toBe(view.titleContainerEl);
    expect(view.actionsEl.classList.contains('view-actions')).toBe(true);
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

  it('routes the older link-hover event to the page preview', async () => {
    const { workspace, workbench } = await setup();
    const seen: unknown[] = [];
    workbench.hoverLinks.on(({ linktext, sourcePath, targetEl }) =>
      seen.push([linktext, sourcePath, targetEl]),
    );
    const day = document.createElement('div');

    workspace.trigger(
      'link-hover',
      { hoverPopover: null },
      day,
      '2026-12-24',
      'Tage/2026-12-24.md',
    );
    workspace.trigger('link-hover', { hoverPopover: null }, null, 'ohne Element');

    expect(seen).toEqual([['2026-12-24', 'Tage/2026-12-24.md', day]]);
  });

  it('registers hover link sources until the plugin unloads', async () => {
    const { plugin, workbench } = await setup();
    plugin.registerHoverLinkSource('mein-plugin', { display: 'Mein Plugin', defaultMod: true });
    expect(workbench.hoverLinks.getSource('mein-plugin')?.defaultMod).toBe(true);
    plugin.unload();
    expect(workbench.hoverLinks.getSource('mein-plugin')).toBeNull();
  });
});

describe('Interna von Tab-Köpfen und Dateibaum', () => {
  it('exposes the tab header elements of a leaf', async () => {
    const { workspace, vault, runtime } = await setup();
    const leaf = workspace.getLeaf();
    await leaf.openFile(vault.getFileByPath('Eins.md')!);
    const header = runtime.getLeafById(leaf.id)!.tabHeader;
    expect(leaf.tabHeaderEl).toBe(header.el);
    expect(leaf.tabHeaderInnerIconEl).toBe(header.iconEl);
    expect(leaf.tabHeaderInnerTitleEl.textContent).toBe('Eins.md');
    expect(leaf.tabHeaderStatusContainerEl).toBe(header.statusEl);
  });

  it('offers fileItems and file-menu for the file explorer', async () => {
    const { workspace, vault, model, index, runtime, workbench } = await setup();
    const actions = new FileActions({
      workbench,
      vault: model,
      operations: new FileOperations({ vault: model, workspace: runtime, metadataCache: index }),
      offerUndo: () => undefined,
      onError: console.error,
    });
    workbench.views.register(
      FILE_EXPLORER_VIEW_TYPE,
      (leaf) =>
        new FileExplorerRuntime(leaf, { workbench, vault: model, actions, onError: console.error }),
    );
    await runtime.ensureDockLeaf('left', FILE_EXPLORER_VIEW_TYPE);
    const view = workspace.getLeavesOfType('file-explorer')[0]!.view as FileExplorerView;
    expect(view).toBeInstanceOf(FileExplorerView);
    const file = vault.getFileByPath('Eins.md')!;
    const item = view.fileItems['Eins.md']!;
    expect(item).toBe(view.fileItems['Eins.md']);
    expect(item.file).toBe(file);
    expect(item.selfEl.classList.contains('nav-file-title')).toBe(true);
    expect(view.fileItems['/']?.file).toBe(vault.getRoot());
    expect(view.fileItems['Fehlt.md']).toBeUndefined();
    expect(Object.keys(view.fileItems)).toContain('Zwei.md');
    expect(Object.values(view.fileItems).map((entry) => entry.file)).toContain(file);

    const handler = vi.fn((...[menu]: unknown[]) => {
      (menu as Menu).addItem((entry) => entry.setTitle('Aus dem Plugin'));
    });
    workspace.on('file-menu', handler);
    item.selfEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    expect(handler).toHaveBeenCalledWith(expect.any(Menu), file, 'file-explorer-context-menu');
    expect(document.body.textContent).toContain('Aus dem Plugin');
  });

  it('triggers files-menu for a selection of several entries', async () => {
    const { workspace, vault, workbench } = await setup();
    const handler = vi.fn((...[menu]: unknown[]) => {
      (menu as Menu).addItem((entry) => entry.setTitle('Für alle'));
    });
    workspace.on('files-menu', handler);
    const menu = new MenuRuntime();
    const entries = [
      entryOf(vault.getFileByPath('Eins.md')!),
      entryOf(vault.getFileByPath('Zwei.md')!),
    ];
    workbench.fileMenus.contributeMany(menu, { entries, source: 'file-explorer-context-menu' });
    expect(handler).toHaveBeenCalledWith(
      expect.any(Menu),
      [vault.getFileByPath('Eins.md'), vault.getFileByPath('Zwei.md')],
      'file-explorer-context-menu',
    );
    menu.showAtPosition({ x: 0, y: 0 }, document);
    expect(document.body.textContent).toContain('Für alle');
  });

  it('öffnet mit getUnpinnedLeaf denselben Tab wie getLeaf(false)', async () => {
    const { workspace } = await setup();
    expect(workspace.getUnpinnedLeaf()).toBe(workspace.getLeaf(false));
  });

  it('dupliziert einen Tab in alter und neuer Form', async () => {
    const { workspace, runtime } = await setup();
    const leaf = workspace.getLeaf();
    await leaf.setViewState({ type: 'note', state: { file: 'Eins.md' } });
    const split = await workspace.duplicateLeaf(leaf, 'horizontal');
    expect(split.getViewState().state).toEqual({ file: 'Eins.md' });
    expect(split.parent).not.toBe(leaf.parent);
    const tab = await workspace.duplicateLeaf(leaf, 'tab');
    expect(tab.parent).toBe(leaf.parent);
    expect(tab.getViewState().type).toBe('note');
    expect(runtime.layout.leaves()).toHaveLength(3);
  });

  it('öffnet Tabs in eigenen Fenstern und verschiebt sie dorthin', async () => {
    const { workspace, runtime } = await setup();
    const popout = workspace.openPopoutLeaf({ size: { width: 640, height: 480 }, x: 10 });
    expect(popout.getRoot()).toBeInstanceOf(WorkspaceWindow);
    expect(runtime.layout.floating[0]?.bounds).toMatchObject({ width: 640, height: 480, x: 10 });
    const leaf = workspace.getLeaf('tab');
    const window = workspace.moveLeafToPopout(leaf);
    expect(window).toBeInstanceOf(WorkspaceWindow);
    expect(leaf.getContainer()).toBe(window);
    expect(workspace.floatingSplit.children).toHaveLength(2);
  });

  it('führt verknüpfte Gruppen und meldet group-change', async () => {
    const { workspace } = await setup();
    const first = workspace.getLeaf();
    const second = workspace.getLeaf('split');
    const changes: unknown[] = [];
    second.on('group-change', (group: unknown) => changes.push(group));
    second.setGroupMember(first);
    expect(first.group).not.toBeNull();
    expect(second.group).toBe(first.group);
    expect(workspace.getGroupLeaves(first.group!)).toEqual([first, second]);
    second.setGroup(null);
    expect(workspace.getGroupLeaves(first.group!)).toEqual([first]);
    expect(changes).toEqual([first.group, null]);
  });

  it('ergänzt das Kontextmenü eines Links und meldet file-menu für vorhandene Ziele', async () => {
    const { workspace, runtime } = await setup();
    const sources: string[] = [];
    workspace.on('file-menu', (...data: unknown[]) => {
      const [, file, source] = data as [Menu, TFile, string];
      sources.push(`${file.path}:${source}`);
    });
    const menu = new Menu();
    expect(workspace.handleLinkContextMenu(menu, 'Zwei#Abschnitt', 'Eins.md')).toBe(true);
    expect(menu.items.map((item) => item.title)).toEqual([
      'In neuem Tab öffnen',
      'Rechts daneben öffnen',
      'In neuem Fenster öffnen',
    ]);
    expect(sources).toEqual(['Zwei.md:link-context-menu']);
    workspace.handleLinkContextMenu(new Menu(), 'Fehlt', 'Eins.md');
    expect(sources).toHaveLength(1);
    menu.items[0]!.callback?.(new MouseEvent('click'));
    await vi.waitFor(() => expect(runtime.layout.leaves()).toHaveLength(2));
  });

  it('hat eine rechte Ribbon-Leiste, die nicht angezeigt wird', async () => {
    // Auto Hide und Sidebar Expand lesen `rightRibbon.containerEl` ungeprüft; Mycel hat rechts
    // keine Leiste, also bleibt sie außerhalb des Dokuments.
    const { workspace } = await setup();
    const ribbon = (workspace as unknown as { rightRibbon: { containerEl: HTMLElement } })
      .rightRibbon;
    expect(ribbon.containerEl.isConnected).toBe(false);
  });

  it('wartet vor dem Beenden auf die Aufgaben aus quit, höchstens bis zur Frist', async () => {
    const { workspace } = await setup();
    const log: string[] = [];
    workspace.on('quit', (...data: unknown[]) => {
      const tasks = data[0] as Tasks;
      tasks.add(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        log.push('aufgeräumt');
      });
      tasks.add(() => Promise.reject(new Error('kaputt')));
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await workspace.runQuitTasks();
    expect(log).toEqual(['aufgeräumt']);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();

    workspace.on('quit', (...data: unknown[]) =>
      (data[0] as Tasks).addPromise(new Promise(() => undefined)),
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const started = Date.now();
    await workspace.runQuitTasks(30);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('zeigt mit leaf.open eine selbst erzeugte View und schließt sie mit dem Tab', async () => {
    const { workspace } = await setup();
    const leaf = workspace.getLeaf();
    const view = new CounterView(leaf);
    await expect(leaf.open(view)).resolves.toBe(view);
    expect(leaf.view).toBe(view);
    expect(leaf.getViewState().type).toBe('counter');
    expect(view.log).toEqual(['load', 'open']);
    leaf.detach();
    await vi.waitFor(() => expect(view.log).toEqual(['load', 'open', 'unload', 'close']));
  });

  it('gibt eState aus openFile und setViewState an die View', async () => {
    const { workspace, vault, plugin } = await setup();
    const seen: unknown[] = [];
    class Sketch extends SketchView {
      override setEphemeralState(state: unknown): void {
        seen.push(state);
      }
    }
    plugin.registerView('sketch', (leaf) => new Sketch(leaf));
    plugin.registerExtensions(['sketch'], 'sketch');
    const leaf = workspace.getLeaf();
    await leaf.openFile(vault.getFileByPath('Bild.sketch')!, { eState: { line: 3 } });
    await leaf.setViewState({ type: 'sketch', state: { file: 'Plan.sketch' } }, { line: 4 });
    workspace.setActiveLeaf(leaf, { focus: true });
    workspace.setActiveLeaf(leaf);
    expect(seen).toEqual([{ line: 3 }, { line: 4 }, { focus: true }]);
  });

  it('findet den zuletzt aktiven Tab je Bereich und die aktive Tab-Gruppe', async () => {
    const { workspace } = await setup();
    const main = workspace.getLeaf();
    const left = workspace.getLeftLeaf(false);
    const popout = workspace.openPopoutLeaf();
    workspace.setActiveLeaf(left);
    workspace.setActiveLeaf(main);
    expect(workspace.getMostRecentLeaf()).toBe(main);
    expect(workspace.getMostRecentLeaf(workspace.leftSplit)).toBe(left);
    expect(workspace.getMostRecentLeaf(workspace.rightSplit)).toBeNull();
    expect(workspace.getMostRecentLeaf(popout.getRoot())).toBe(popout);
    expect(workspace.activeTabGroup).toBe(main.parent);
    expect(workspace.activeTabGroup?.isStacked).toBe(false);
  });

  it('meldet eigene Fenster und rüstet dort die globalen Helfer nach', async () => {
    const { workspace, workbench, runtime } = await setup();
    const events: unknown[][] = [];
    workspace.on('window-open', (...data: unknown[]) => events.push(['open', ...data]));
    workspace.on('window-close', (...data: unknown[]) => events.push(['close', ...data]));
    const popout = workspace.openPopoutLeaf();
    const frame = document.body.appendChild(document.createElement('iframe'));
    const window = frame.contentWindow!;
    const attached = workbench.popouts.attach(runtime.layout.floating[0]!.id, window);
    const item = popout.getContainer();
    expect(events).toEqual([['open', item, window]]);
    expect(item.doc).toBe(window.document);
    expect('createDiv' in window.document.body).toBe(true);
    // Excalidraw räumt beim Schließen nach `item.doc` auf; das Hauptfenster träfe es sonst mit.
    const closed: Document[] = [];
    workspace.on('window-close', (closing: unknown) => {
      closed.push((closing as typeof item).doc);
    });
    const { document: popoutDocument } = window;
    attached.dispose();
    expect(events.at(-1)).toEqual(['close', item, window]);
    expect(closed).toEqual([popoutDocument]);
  });

  it('ersetzt das Layout und öffnet Links mit Zustand', async () => {
    const { workspace, runtime } = await setup();
    await workspace.openLinkText('Zwei', 'Eins.md', 'tab', { active: false });
    expect(runtime.layout.leaves(runtime.layout.main)).toHaveLength(2);
    const layout = workspace.getLayout();
    layout['main'] = {
      id: 'm',
      type: 'split',
      children: [{ id: 'l', type: 'leaf', state: { type: 'note', state: { file: 'Eins.md' } } }],
    };
    layout['active'] = 'l';
    await workspace.changeLayout(layout);
    expect(runtime.layout.leaves(runtime.layout.main)).toHaveLength(1);
    expect(workspace.getActiveFile()?.path).toBe('Eins.md');
  });

  it('ruft beim Start das Öffnungsverhalten, das Homepage einwickelt', async () => {
    const { app, workspace } = await setup();
    const log: string[] = [];
    workspace.onLayoutReady(() => log.push('bereit'));
    app.runOpeningBehavior = () => log.push('öffnen');
    workspace.markLayoutReady();
    workspace.markLayoutReady();
    expect(log).toEqual(['bereit', 'öffnen']);
  });

  it('nimmt Knöpfe in die Ribbon-Leiste auf und wieder heraus', async () => {
    const { workspace } = await setup();
    const ribbon = workspace.leftRibbon;
    const clicked = vi.fn();
    const first = ribbon.addRibbonItemButton('cmdr:a', 'star', 'Erster', clicked);
    first.click();
    expect(clicked).toHaveBeenCalledOnce();
    ribbon.addRibbonItemButton('cmdr:b', 'star', 'Zweiter', clicked);
    expect(ribbon.items.map(({ id, title }) => [id, title])).toEqual([
      ['cmdr:a', 'Erster'],
      ['cmdr:b', 'Zweiter'],
    ]);
    ribbon.removeRibbonAction('cmdr:a');
    // Terminal nennt den Titel statt der ID.
    ribbon.removeRibbonAction('Zweiter');
    ribbon.removeRibbonAction('fehlt');
    expect(ribbon.items).toEqual([]);
    ribbon.hide();
    expect(ribbon.containerEl.style.display).toBe('none');
    ribbon.show();
    expect(ribbon.containerEl.style.display).toBe('');
    // Die rechte Leiste gibt es nicht; ein Knopf dafür bleibt lose.
    workspace.rightRibbon.addRibbonItemButton('x', 'star', 'X', clicked);
    expect(workspace.rightRibbon.items).toEqual([]);
  });
});
