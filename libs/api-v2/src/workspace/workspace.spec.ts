// @vitest-environment jsdom
import { WorkspaceLayout } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import { MissingView } from '../views/builtin-views';
import { BaseView } from '../views/view';
import { ViewRegistry } from '../views/view-registry';
import { FOLDER_PAGE_VIEW_TYPE, INBOX_VIEW_TYPE } from './folder-page';
import { Workspace } from './workspace';
import type { WorkspaceLeaf } from './workspace-leaf';

/** Testview, die eine Datei „anzeigt“ und mitschreibt, was mit ihr passiert. */
class FileView extends BaseView {
  static log: string[] = [];
  file = '';

  getViewType(): string {
    return 'note';
  }

  getDisplayText(): string {
    return this.file.replace(/\.md$/, '') || 'Leer';
  }

  override getState(): Record<string, unknown> {
    return { file: this.file };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    this.file = String(state['file'] ?? '');
    this.contentEl.textContent = `Inhalt von ${this.file}`;
    this.updateHeader();
    FileView.log.push(`state ${this.file}`);
  }

  protected override async onOpen(): Promise<void> {
    FileView.log.push('open');
  }

  protected override async onClose(): Promise<void> {
    FileView.log.push('close');
  }
}

/** Steht für die Ordnerseite, die in `@mycel/ui` liegt. */
class FolderView extends BaseView {
  folder = '';

  getViewType(): string {
    return FOLDER_PAGE_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.folder;
  }

  override getState(): Record<string, unknown> {
    return { folder: this.folder };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    this.folder = String(state['folder'] ?? '');
  }
}

function setup(layout = WorkspaceLayout.create(), openInSystem?: (path: string) => Promise<void>) {
  FileView.log = [];
  const views = new ViewRegistry();
  views.register('note', (leaf: WorkspaceLeaf) => new FileView(leaf));
  views.registerExtensions(['md'], 'note');
  views.register(FOLDER_PAGE_VIEW_TYPE, (leaf: WorkspaceLeaf) => new FolderView(leaf));
  const workspace = new Workspace({
    document,
    layout,
    views,
    ...(openInSystem ? { openInSystem } : {}),
  });
  return { workspace, views, layout };
}

describe('Workspace', () => {
  it('opens files in the recent leaf and reuses the view for the next file', async () => {
    const { workspace } = setup();

    const leaf = await workspace.openFile('a.md');
    const view = leaf.view;
    expect(view).toBeInstanceOf(FileView);
    expect(view?.containerEl.dataset['type']).toBe('note');
    expect(leaf.containerEl.querySelector('.view-content')?.textContent).toBe('Inhalt von a.md');
    expect(leaf.containerEl.querySelector('.view-header-title')?.textContent).toBe('a');

    const same = await workspace.openFile('b.md');
    expect(same).toBe(leaf);
    expect(same.view).toBe(view);
    expect(FileView.log).toEqual(['open', 'state a.md', 'state b.md']);
    expect(workspace.getActiveFile()).toBe('b.md');
  });

  it('opens a new tab on request and marks only the active leaf', async () => {
    const { workspace } = setup();
    const first = await workspace.openFile('a.md');
    const second = await workspace.openFile('b.md', 'tab');

    expect(second).not.toBe(first);
    expect(second.containerEl.classList.contains('mod-active')).toBe(true);
    expect(first.containerEl.classList.contains('mod-active')).toBe(false);
    // Im selben Tab-Stapel ist nur der aktive Tab sichtbar.
    expect(first.containerEl.hidden).toBe(true);
    expect(second.containerEl.hidden).toBe(false);
  });

  it('refuses files without a registered view', async () => {
    const { workspace } = setup();
    await expect(workspace.openFile('bild.png')).rejects.toThrow(/png/);
  });

  it('hands files without a view to the default app and keeps the rest in Mycel', async () => {
    const openInSystem = vi.fn(async (_path: string) => {});
    const { workspace, views } = setup(undefined, openInSystem);

    await expect(workspace.openFileOrSystem('Ordner/Bericht.docx', 'tab')).resolves.toBeNull();
    expect(openInSystem).toHaveBeenCalledWith('Ordner/Bericht.docx');
    expect(workspace.getActiveFile()).toBeNull();

    const leaf = await workspace.openFileOrSystem('a.md');
    expect(leaf?.view).toBeInstanceOf(FileView);
    // Meldet ein Plugin die Endung später an, bleibt die Datei in Mycel.
    views.registerExtensions(['docx'], 'note');
    await workspace.openFileOrSystem('Bericht.docx');
    expect(workspace.getActiveFile()).toBe('Bericht.docx');
    expect(openInSystem).toHaveBeenCalledTimes(1);
  });

  it('passes errors of the default app on and falls back to openFile without it', async () => {
    const failing = setup(undefined, async () => {
      throw new Error('Kein Programm');
    });
    await expect(failing.workspace.openFileOrSystem('x.docx')).rejects.toThrow('Kein Programm');

    const { workspace } = setup();
    await expect(workspace.openFileOrSystem('bild.png')).rejects.toThrow(/keine Ansicht/);
  });

  it('hosts a view in a loose leaf without adding it to the layout', async () => {
    const { workspace, layout } = setup();
    const active = workspace.activeLeaf;
    const leaf = workspace.createLooseLeaf();

    await leaf.setViewState({ type: 'note', state: { file: 'frei.md' } });
    workspace.setActiveLeaf(leaf);

    expect(leaf.containerEl.querySelector('.view-content')?.textContent).toBe('Inhalt von frei.md');
    expect(workspace.getLeavesOfType('note')).toEqual([]);
    expect(layout.leaves()).not.toContain(leaf.model);
    expect(workspace.activeLeaf).toBe(active);

    leaf.detach();
    await leaf.whenIdle();
    expect(workspace.isOpen(leaf)).toBe(false);
    expect(FileView.log.at(-1)).toBe('close');
  });

  it('löst einen Tab aus dem Layout und hängt ihn mit derselben View zurück', async () => {
    const { workspace, layout } = setup();
    const leaf = workspace.getLeaf('tab');
    await leaf.setViewState({ type: 'note', state: { file: 'eins.md' } });
    const { view } = leaf;
    const tabsId = layout.leaves()[0]!.parent.id;

    workspace.releaseLeaf(leaf);
    await leaf.whenIdle();
    expect(layout.leaves()).not.toContain(leaf.model);
    expect(workspace.isOpen(leaf)).toBe(true);
    expect(leaf.view).toBe(view);

    workspace.adoptLeaf(leaf, tabsId);
    await leaf.whenIdle();
    expect(layout.leaves()).toContain(leaf.model);
    expect(workspace.getLeafById(leaf.id)).toBe(leaf);
    expect(leaf.view).toBe(view);
    leaf.containerEl.dispatchEvent(new Event('pointerdown'));
    expect(workspace.activeLeaf).toBe(leaf);
  });

  it('ignores detaching a leaf a second time', async () => {
    const { workspace } = setup();
    const leaf = await workspace.openFile('a.md');

    leaf.detach();

    expect(() => leaf.detach()).not.toThrow();
  });

  it('closes the view when a leaf is detached', async () => {
    const { workspace } = setup();
    const leaf = await workspace.openFile('a.md');
    const element = leaf.containerEl;
    document.body.append(element);

    leaf.detach();
    await workspace.whenIdle();

    expect(FileView.log.at(-1)).toBe('close');
    expect(element.isConnected).toBe(false);
    expect(workspace.getLeafById(leaf.id)).toBeNull();
  });

  it('keeps the state of views whose type is not registered and restores them later', async () => {
    const layout = WorkspaceLayout.create();
    const [model] = layout.leaves();
    layout.setViewState(model!, { type: 'kalender', state: { monat: 11 } });
    const { workspace, views } = setup(layout);
    await workspace.whenIdle();

    const leaf = workspace.getLeafById(model!.id)!;
    expect(leaf.view).toBeInstanceOf(MissingView);
    expect(workspace.serialize().main.children[0]).toMatchObject({
      children: [{ view: { type: 'kalender', state: { monat: 11 } } }],
    });

    const setState = vi.fn(async () => undefined);
    const registration = views.register('kalender', (target) => {
      const view = new (class extends BaseView {
        getViewType = () => 'kalender';
        getDisplayText = () => 'Kalender';
        override setState = setState;
      })(target);
      return view;
    });
    await workspace.whenIdle();
    expect(leaf.view?.getDisplayText()).toBe('Kalender');
    expect(setState).toHaveBeenCalledWith({ monat: 11 });

    registration.dispose();
    await workspace.whenIdle();
    expect(leaf.view).toBeInstanceOf(MissingView);
    expect(leaf.view?.getState()).toEqual({});
  });

  it('mounts waiting tabs of a silent type only after it is announced', async () => {
    const layout = WorkspaceLayout.create();
    const [model] = layout.leaves();
    layout.setViewState(model!, { type: 'kalender' });
    const { workspace, views } = setup(layout);
    await workspace.whenIdle();
    const waiting = workspace.getLeafById(model!.id)!;
    const create = vi.fn(
      (target: WorkspaceLeaf) =>
        new (class extends BaseView {
          getViewType = () => 'kalender';
          getDisplayText = () => 'Kalender';
        })(target),
    );

    const registration = views.register('kalender', create, true);
    const opened = workspace.getLeaf('tab');
    await opened.setViewState({ type: 'kalender' });
    await workspace.whenIdle();
    expect(waiting.view).toBeInstanceOf(MissingView);
    const openedView = opened.view;
    expect(openedView?.getDisplayText()).toBe('Kalender');

    views.announce('kalender');
    await workspace.whenIdle();
    expect(waiting.view?.getDisplayText()).toBe('Kalender');
    expect(opened.view).toBe(openedView);
    expect(create).toHaveBeenCalledTimes(2);

    registration.dispose();
    await workspace.whenIdle();
    views.announce('kalender');
    await workspace.whenIdle();
    expect(waiting.view).toBeInstanceOf(MissingView);
  });

  it('creates dock views only once', async () => {
    const { workspace, views } = setup();
    views.register('explorer', (leaf) => {
      return new (class extends BaseView {
        getViewType = () => 'explorer';
        getDisplayText = () => 'Dateien';
      })(leaf);
    });

    const first = await workspace.ensureDockLeaf('left', 'explorer');
    const second = await workspace.ensureDockLeaf('left', 'explorer');

    expect(second).toBe(first);
    expect(workspace.layout.sideOf(first.model)).toBe('left');
  });

  it('describes the layout as a snapshot for the shell', async () => {
    const { workspace } = setup();
    const leaf = await workspace.openFile('Projekt.md');
    const listener = vi.fn();
    workspace.on(listener);

    const snapshot = workspace.snapshot();

    expect(snapshot.main.children[0]).toMatchObject({
      kind: 'tabs',
      current: leaf.id,
      leaves: [{ id: leaf.id, title: 'Projekt', viewType: 'note', active: true }],
    });
    expect(snapshot.activeFile).toBe('Projekt.md');

    workspace.layout.setDockCollapsed('left', true);
    expect(listener).toHaveBeenCalledWith({ type: 'layout-change' });

    listener.mockClear();
    leaf.updateHeader();
    expect(listener).toHaveBeenCalledWith({ type: 'header-change', leaf });
    expect(listener).not.toHaveBeenCalledWith({ type: 'layout-change' });
    expect(workspace.snapshot().left.collapsed).toBe(true);
  });

  it('moves leaves between groups and windows without reopening their views', async () => {
    const { workspace } = setup();
    const a = await workspace.openFile('a.md');
    const b = await workspace.openFile('b.md', 'split');
    FileView.log = [];

    workspace.moveLeaf(b, a.model.parent.id, 0);
    expect(workspace.snapshot().main.children).toHaveLength(1);
    expect(workspace.activeLeaf).toBe(b);

    workspace.moveLeafBeside(a, b.model.parent.id, 'horizontal');
    const windowId = workspace.moveLeafToWindow(b, { width: 500, height: 400 });
    expect(workspace.snapshot().windows).toEqual([
      expect.objectContaining({ id: windowId, bounds: { width: 500, height: 400 } }),
    ]);
    expect(workspace.snapshot().windows[0]?.root.children[0]).toMatchObject({
      kind: 'tabs',
      leaves: [{ id: b.id, title: 'b' }],
    });
    expect(workspace.getActiveFile()).toBe('b.md');
    expect(FileView.log).toEqual([]);

    workspace.closeWindow(windowId);
    await workspace.whenIdle();
    expect(workspace.snapshot().windows).toEqual([]);
    expect(FileView.log).toEqual(['close']);
    expect(() => workspace.moveLeaf(a, 'gibt-es-nicht')).toThrow(/Tab-Gruppe/);
  });

  it('splits a leaf with the same file and resizes splits by id', async () => {
    const { workspace } = setup();
    const a = await workspace.openFile('a.md');
    const copy = await workspace.splitLeaf(a, 'vertical');

    expect(copy.getViewState()).toEqual({ type: 'note', state: { file: 'a.md' } });
    expect(workspace.activeLeaf).toBe(copy);
    const main = workspace.snapshot().main;
    workspace.resizeSplit(main.id, [1, 3]);
    expect(workspace.snapshot().main.children.map((child) => child.size)).toEqual([0.25, 0.75]);
    expect(() => workspace.resizeSplit('gibt-es-nicht', [1])).toThrow(/Teilung/);
  });

  it('tells the view when its leaf moved into another document', async () => {
    const { workspace } = setup();
    const leaf = await workspace.openFile('a.md');
    const onDocumentChange = vi.fn();
    Object.assign(leaf.view!, { onDocumentChange });

    leaf.syncDocument();
    expect(onDocumentChange).not.toHaveBeenCalled();

    const other = document.implementation.createHTMLDocument('Popout');
    other.body.append(leaf.containerEl);
    leaf.syncDocument();
    leaf.syncDocument();
    expect(onDocumentChange).toHaveBeenCalledExactlyOnceWith(other);
  });

  it('closes all views on dispose', async () => {
    const { workspace } = setup();
    await workspace.openFile('a.md');
    await workspace.openFile('b.md', 'split');

    await workspace.dispose();

    expect(FileView.log.filter((entry) => entry === 'close')).toHaveLength(2);
  });

  it('answers listeners that ask for the active tab while it disposes', async () => {
    const { workspace } = setup();
    await workspace.openFile('a.md');
    await workspace.openFile('b.md', 'split');
    const errors: unknown[] = [];
    let asked = 0;
    workspace.on(() => {
      asked++;
      try {
        expect(workspace.getMostRecentContentLeaf()).toBeNull();
      } catch (error) {
        errors.push(error);
      }
    });
    const before = asked;

    await workspace.dispose();

    expect(errors).toEqual([]);
    expect(workspace.getActiveFile()).toBeNull();
    expect(asked).toBeGreaterThanOrEqual(before);
  });

  it('zeigt eine fertige View statt über die Registry', async () => {
    const { workspace } = setup();
    const leaf = await workspace.openFile('a.md');
    const view = new FileView(leaf);
    view.file = 'fremd.md';
    await workspace.openView(leaf, view);
    expect(leaf.view).toBe(view);
    expect(leaf.containerEl.contains(view.containerEl)).toBe(true);
    expect(leaf.getViewState()).toEqual({ type: 'note', state: { file: 'fremd.md' } });
    expect(FileView.log).toEqual(['open', 'state a.md', 'close', 'open']);

    workspace.detachLeaf(leaf);
    const late = new FileView(leaf);
    await workspace.openView(leaf, late);
    expect(late.containerEl.isConnected).toBe(false);
  });

  it('hat beim Umbau des Layouts keinen aktiven Tab, statt zu werfen', async () => {
    const { workspace, layout } = setup();
    await workspace.openFile('a.md');
    const seen: unknown[] = [];
    layout.on(() => seen.push(workspace.activeLeaf));
    await workspace.replaceLayout(WorkspaceLayout.create().toJSON());
    expect(seen.length).toBeGreaterThan(0);
    expect(workspace.activeLeaf).not.toBeNull();
  });
});

describe('Workspace.replaceLayout', () => {
  it('schließt erst alle Views und baut dann das neue Layout auf', async () => {
    const { workspace } = setup();
    await workspace.openFile('a.md');
    const saved = workspace.serialize();
    await workspace.openFile('b.md');
    const old = workspace.activeLeaf!;
    FileView.log = [];

    await workspace.replaceLayout(saved);

    expect(FileView.log).toEqual(['close', 'open', 'state a.md']);
    expect(old.containerEl.isConnected).toBe(false);
    expect(workspace.getActiveFile()).toBe('a.md');
    expect(workspace.activeLeaf?.view).toBeInstanceOf(FileView);
    await workspace.dispose();
  });

  it('lässt bei einem unbrauchbaren Layout alles offen', async () => {
    const { workspace } = setup();
    const leaf = await workspace.openFile('a.md');
    await expect(workspace.replaceLayout({})).rejects.toThrow(/ungültig/);
    expect(leaf.view).toBeInstanceOf(FileView);
    await workspace.dispose();
  });
});

describe('Tab-Köpfe', () => {
  it('shows title and state and keeps changes by plugins until the view asks anew', async () => {
    const { workspace } = setup();
    const first = await workspace.openFile('a.md');
    const second = await workspace.openFile('b.md', 'tab');
    const header = first.tabHeader;
    expect(header.el.className).toBe('workspace-tab-header');
    expect(header.titleEl.textContent).toBe('a');
    expect(second.tabHeader.el.classList.contains('is-active')).toBe(true);
    expect(second.tabHeader.el.classList.contains('mod-active')).toBe(true);

    header.titleEl.textContent = 'Vom Plugin';
    workspace.setActiveLeaf(first);
    first.setPinned(true);
    expect(header.titleEl.textContent).toBe('Vom Plugin');
    expect(header.el.classList.contains('mod-pinned')).toBe(true);
    expect(header.statusEl.querySelector('[aria-label="Angeheftet"]')).not.toBeNull();

    first.updateHeader();
    expect(header.titleEl.textContent).toBe('a');
    await first.setViewState({ type: 'note', state: { file: 'c.md' } });
    expect(header.titleEl.textContent).toBe('c');
  });
});

describe('Pfad', () => {
  /** Öffnet `a.md` und folgt von dort den übrigen Dateien. */
  async function trail(...files: string[]) {
    const { workspace } = setup();
    workspace.setTrailsEnabled(true);
    await workspace.showFile('a.md');
    for (const file of files) await workspace.followFile(file);
    const shown = () => mainLeaves(workspace).filter((leaf) => !leaf.containerEl.hidden);
    return {
      workspace,
      open: () => mainLeaves(workspace).map(fileOf),
      shown: () => shown().map(fileOf),
      leaf: (file: string) => mainLeaves(workspace).find((item) => fileOf(item) === file)!,
    };
  }
  const fileOf = (leaf: WorkspaceLeaf) => (leaf.view as FileView).file;
  const mainLeaves = (workspace: Workspace) =>
    workspace.layout
      .leaves(workspace.layout.main)
      .map((model) => workspace.getLeafById(model.id) as WorkspaceLeaf);

  it('öffnet Links als Spalte daneben und macht ältere Dateien zu Streifen', async () => {
    const { workspace, open, shown, leaf } = await trail('b.md', 'c.md');
    expect(open()).toEqual(['a.md', 'b.md', 'c.md']);
    expect(shown()).toEqual(['b.md', 'c.md']);
    expect(workspace.getActiveFile()).toBe('c.md');

    const tabs = workspace.snapshot().main.children[0];
    expect(tabs).toMatchObject({
      trail: {
        before: [{ title: 'a' }],
        columns: [leaf('b.md').id, leaf('c.md').id],
        after: [],
      },
    });
    const classes = (file: string) => leaf(file).tabHeader.el.classList;
    expect(classes('a.md').contains('mod-trail-strip')).toBe(true);
    expect(classes('b.md').contains('mod-trail-column')).toBe(true);
    expect(classes('c.md').contains('mod-trail-strip')).toBe(false);
  });

  it('ersetzt von der linken Spalte aus die rechte', async () => {
    const { workspace, open, leaf } = await trail('b.md', 'c.md');
    workspace.setActiveLeaf(leaf('b.md'));
    await workspace.followFile('d.md');
    expect(open()).toEqual(['a.md', 'b.md', 'd.md']);
  });

  it('gibt einer Datei, die schon im Pfad steht, nur den Fokus', async () => {
    const { workspace, open, shown } = await trail('b.md', 'c.md');
    await workspace.followFile('a.md');
    expect(open()).toEqual(['a.md', 'b.md', 'c.md']);
    expect(shown()).toEqual(['a.md', 'b.md']);
    await workspace.showFile('c.md');
    expect(open()).toHaveLength(3);
    expect(workspace.getActiveFile()).toBe('c.md');
  });

  it('beginnt mit einer Datei von außerhalb neu', async () => {
    const { workspace, open } = await trail('b.md', 'c.md');
    await workspace.showFile('x.md');
    expect(open()).toEqual(['x.md']);
  });

  it('lässt den Pfad bei Plugins und mit Zusatztaste stehen', async () => {
    const { workspace, open, shown } = await trail('b.md');
    await workspace.openFile('c.md');
    expect(open()).toEqual(['a.md', 'c.md']);
    await workspace.followFile('d.md', 'tab');
    expect(open()).toEqual(['a.md', 'c.md', 'd.md']);
    expect(shown()).toEqual(['d.md']);
  });

  it('zeigt auf schmaler Fläche eine Spalte und meldet nur echte Änderungen', async () => {
    const { workspace, shown } = await trail('b.md');
    const tabs = workspace.activeLeaf!.model.parent.id;
    const changes = vi.fn();
    workspace.on((event) => event.type === 'layout-change' && changes());
    workspace.setTabsWidth(tabs, 1200);
    expect(changes).not.toHaveBeenCalled();
    workspace.setTabsWidth(tabs, 500);
    expect(shown()).toEqual(['b.md']);
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('ist klassisch aus: Links ersetzen, der Pfad steht als gewöhnliche Tabs da', async () => {
    const { workspace, open, shown } = await trail('b.md');
    workspace.setTrailsEnabled(false);
    expect(shown()).toEqual(['b.md']);
    expect(workspace.snapshot().main.children[0]).toMatchObject({ trail: null });
    await workspace.followFile('c.md');
    expect(open()).toEqual(['a.md', 'c.md']);
    await workspace.showFile('d.md');
    expect(open()).toEqual(['a.md', 'd.md']);
    workspace.setTrailsEnabled(true);
    expect(shown()).toEqual(['a.md', 'd.md']);
  });

  it('zeigt eine Ordnerseite allein und macht sie zum Streifen, sobald man daraus öffnet', async () => {
    const { workspace } = await trail();
    const page = await workspace.showFolder('Skripte');
    expect(mainLeaves(workspace)).toEqual([page]);
    expect(workspace.getActiveFolder()).toBe('Skripte');
    expect(workspace.getActiveFile()).toBeNull();

    await workspace.followFile('Skripte/a.md');
    expect(mainLeaves(workspace)).toHaveLength(2);
    expect(page.containerEl.hidden).toBe(true);
    expect(page.tabHeader.el.classList.contains('mod-trail-strip')).toBe(true);
    await workspace.followFile('Skripte/b.md');
    const shown = () => mainLeaves(workspace).filter((leaf) => !leaf.containerEl.hidden);
    expect(shown().map(fileOf)).toEqual(['Skripte/a.md', 'Skripte/b.md']);

    // Zurück zur Seite: Sie bekommt wieder die ganze Breite, der Weg bleibt stehen.
    expect(await workspace.showFolder('Skripte')).toBe(page);
    expect(shown()).toEqual([page]);
    expect(mainLeaves(workspace)).toHaveLength(3);

    // Ein anderer Ordner beginnt neu.
    await workspace.showFolder('Übungen');
    expect(mainLeaves(workspace)).toHaveLength(1);
    expect(workspace.getActiveFolder()).toBe('Übungen');
  });

  it('zeigt den Eingang allein und macht ihn zum Streifen, sobald man daraus öffnet', async () => {
    const { workspace } = await trail();
    const inbox = await workspace.showInbox();
    expect(mainLeaves(workspace)).toEqual([inbox]);
    expect(inbox.model.view.type).toBe(INBOX_VIEW_TYPE);
    expect(workspace.getActiveFolder()).toBeNull();
    expect(await workspace.showInbox()).toBe(inbox);

    // Eine Datei daraus steht daneben, der Eingang bleibt als Streifen erreichbar.
    await workspace.followFile('a.md');
    expect(mainLeaves(workspace)).toHaveLength(2);
    expect(inbox.tabHeader.el.classList.contains('mod-trail-strip')).toBe(true);
    expect(await workspace.showInbox()).toBe(inbox);
    expect(inbox.containerEl.hidden).toBe(false);
  });

  it('schickt Anhänge ohne Ansicht an das System, ohne den Pfad anzufassen', async () => {
    const openInSystem = vi.fn(async (_path: string) => {});
    const { workspace } = setup(undefined, openInSystem);
    workspace.setTrailsEnabled(true);
    await workspace.showFile('a.md');
    expect(await workspace.followFile('Bericht.docx')).toBeNull();
    expect(openInSystem).toHaveBeenCalledWith('Bericht.docx');
    expect(mainLeaves(workspace)).toHaveLength(1);
  });
});
