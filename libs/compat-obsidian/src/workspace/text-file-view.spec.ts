// @vitest-environment jsdom
import { MemoryVaultAdapter, Workbench, Workspace as WorkspaceRuntime } from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { Plugin } from '../api/plugin';
import { TEXT_FILE_SAVE_DELAY_MS, TextFileView } from './text-file-view';

/** Brett mit einer Karte je Zeile, gebaut wie ein Kanban-Plugin auf `TextFileView`. */
class BoardView extends TextFileView {
  cards: string[] = [];
  log: string[] = [];

  getViewType(): string {
    return 'board';
  }

  getViewData(): string {
    return this.cards.join('\n');
  }

  setViewData(data: string, clear: boolean): void {
    this.log.push(`set ${clear ? 'clear' : 'keep'}`);
    if (clear) this.clear();
    this.cards = data.split('\n');
  }

  clear(): void {
    this.cards = [];
  }

  addCard(text: string): void {
    this.cards.push(text);
    this.requestSave();
  }
}

class BoardPlugin extends Plugin {
  override onload(): void {
    this.registerView('board', (leaf) => new BoardView(leaf));
    this.registerExtensions(['board'], 'board');
  }
}

const MANIFEST = {
  id: 'board',
  name: 'Board',
  author: '',
  version: '1.0.0',
  minAppVersion: '1.0.0',
  description: '',
};

async function setup() {
  document.body.innerHTML = '<div class="workspace"></div>';
  const adapter = new MemoryVaultAdapter({ 'Plan.board': 'A\nB', 'Zwei.board': 'X' });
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
  const runtime = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const app = new App(workbench, { vault: model, metadataCache: index, workspace: runtime });
  new BoardPlugin(app, MANIFEST).load();

  async function open(path: string) {
    const leaf = app.workspace.getLeaf();
    await leaf.openFile(app.vault.getFileByPath(path)!);
    return { leaf, view: leaf.view as BoardView };
  }

  /** Simuliert eine Änderung auf der Festplatte, wie der Watcher sie meldet. */
  async function writeOnDisk(path: string, text: string): Promise<void> {
    await adapter.write(path, text);
    await model.applyChanges([{ type: 'update', path }]);
  }

  return { adapter, app, open, writeOnDisk };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('TextFileView', () => {
  it('reads the file and hands it to setViewData with clear', async () => {
    const { open } = await setup();
    const { view } = await open('Plan.board');
    expect(view).toBeInstanceOf(TextFileView);
    expect(view.cards).toEqual(['A', 'B']);
    expect(view.data).toBe('A\nB');
    expect(view.log).toEqual(['set clear']);
  });

  it('saves two seconds after the last requestSave', async () => {
    vi.useFakeTimers();
    const { adapter, open } = await setup();
    const { view } = await open('Plan.board');

    view.addCard('C');
    await vi.advanceTimersByTimeAsync(TEXT_FILE_SAVE_DELAY_MS - 1);
    view.addCard('D');
    await vi.advanceTimersByTimeAsync(TEXT_FILE_SAVE_DELAY_MS - 1);
    expect(await adapter.read('Plan.board')).toBe('A\nB');
    await vi.advanceTimersByTimeAsync(1);
    expect(await adapter.read('Plan.board')).toBe('A\nB\nC\nD');
    expect(view.data).toBe('A\nB\nC\nD');
  });

  it('saves unsaved changes when switching files and when closing', async () => {
    const { adapter, app, open } = await setup();
    const { leaf, view } = await open('Plan.board');
    view.addCard('C');

    await leaf.openFile(app.vault.getFileByPath('Zwei.board')!);
    expect(await adapter.read('Plan.board')).toBe('A\nB\nC');
    expect(view.cards).toEqual(['X']);

    view.addCard('Y');
    leaf.detach();
    await vi.waitFor(async () => expect(await adapter.read('Zwei.board')).toBe('X\nY'));
  });

  it('takes over changes on disk unless it has unsaved changes', async () => {
    const { adapter, open, writeOnDisk } = await setup();
    const { view } = await open('Plan.board');

    await writeOnDisk('Plan.board', 'A\nB\nvon außen');
    await vi.waitFor(() => expect(view.cards).toEqual(['A', 'B', 'von außen']));
    expect(view.log.at(-1)).toBe('set keep');

    view.addCard('eigene');
    await writeOnDisk('Plan.board', 'überschrieben');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(view.cards).toEqual(['A', 'B', 'von außen', 'eigene']);

    // Beim Speichern bleibt der Text der View, und der andere liegt daneben.
    await view.save();
    expect(await adapter.read('Plan.board')).toBe('A\nB\nvon außen\neigene');
    const { files } = await adapter.list('/');
    const copy = files.find((path) => path.startsWith('Plan (Konflikt, '))!;
    expect(await adapter.read(copy)).toBe('überschrieben');
  });

  it('takes over changes on disk even if the view only returns the text of its last save', async () => {
    const { adapter, open, writeOnDisk } = await setup();
    const { view } = await open('Zwei.board');
    // Wie Excalidraw: vor dem ersten Speichern leer, danach der zuletzt gespeicherte Text.
    let prepared = '';
    vi.spyOn(view, 'getViewData').mockImplementation(() => prepared);
    await view.onLoadFile(view.file!);

    await writeOnDisk('Zwei.board', 'X\nvon außen');
    await vi.waitFor(() => expect(view.cards).toEqual(['X', 'von außen']));
    await writeOnDisk('Zwei.board', 'X\nnochmal');
    await vi.waitFor(() => expect(view.cards).toEqual(['X', 'nochmal']));

    prepared = 'X\nnochmal\neigene';
    await view.save();
    expect(await adapter.read('Zwei.board')).toBe('X\nnochmal\neigene');
    expect((await adapter.list('/')).files).toHaveLength(2);
  });

  it('does not hand changes on disk to a view that closed while reading them', async () => {
    const { app, open, writeOnDisk } = await setup();
    const { leaf, view } = await open('Plan.board');
    const read = app.vault.read.bind(app.vault);
    vi.spyOn(app.vault, 'read').mockImplementationOnce(async (file) => {
      const text = await read(file);
      leaf.detach();
      await vi.waitFor(() => expect(view._loaded).toBe(false));
      return text;
    });
    await writeOnDisk('Plan.board', 'von außen');
    await vi.waitFor(() => expect(view._loaded).toBe(false));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(view.log).toEqual(['set clear']);
  });

  it('opens files of views that cannot return their text yet', async () => {
    const { open } = await setup();
    const { view } = await open('Plan.board');
    vi.spyOn(view, 'getViewData').mockImplementationOnce(() => {
      throw new Error('noch nicht aufgebaut');
    });
    await view.onLoadFile(view.file!);
    expect(view.cards).toEqual(['A', 'B']);
  });

  it('does not reload after its own save', async () => {
    const { adapter, open } = await setup();
    const { view } = await open('Plan.board');
    view.addCard('C');
    await view.save();
    expect(await adapter.read('Plan.board')).toBe('A\nB\nC');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(view.log).toEqual(['set clear']);
  });
});
