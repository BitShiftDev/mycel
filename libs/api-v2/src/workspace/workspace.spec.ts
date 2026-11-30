// @vitest-environment jsdom
import { WorkspaceLayout } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import { MissingView } from '../views/builtin-views';
import { BaseView } from '../views/view';
import { ViewRegistry } from '../views/view-registry';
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

function setup(layout = WorkspaceLayout.create()) {
  FileView.log = [];
  const views = new ViewRegistry();
  views.register('note', (leaf: WorkspaceLeaf) => new FileView(leaf));
  views.registerExtensions(['md'], 'note');
  const workspace = new Workspace({ document, layout, views });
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
    expect(workspace.snapshot().left.collapsed).toBe(true);
  });

  it('closes all views on dispose', async () => {
    const { workspace } = setup();
    await workspace.openFile('a.md');
    await workspace.openFile('b.md', 'split');

    await workspace.dispose();

    expect(FileView.log.filter((entry) => entry === 'close')).toHaveLength(2);
  });
});
