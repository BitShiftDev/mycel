// @vitest-environment jsdom
import { EditorView } from '@codemirror/view';
import { MemoryVaultAdapter, Vault, WorkspaceLayout } from '@mycel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from './markdown-view';

const SAVE_DELAY = 50;

async function setup(files: Record<string, string>) {
  let time = 1;
  const adapter = new MemoryVaultAdapter(files, () => time++);
  const vault = new Vault(adapter);
  await vault.load();
  const saveErrors: unknown[] = [];
  const views = new ViewRegistry();
  views.register(
    MARKDOWN_VIEW_TYPE,
    (leaf) =>
      new MarkdownView(leaf, vault, {
        saveDelay: SAVE_DELAY,
        onSaveError: (error) => saveErrors.push(error),
      }),
  );
  views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);

  async function open(path: string): Promise<MarkdownView> {
    const leaf = await workspace.openFile(path);
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) throw new Error('Keine MarkdownView');
    return view;
  }

  /** Simuliert eine Änderung auf der Festplatte, wie der Watcher sie meldet. */
  async function writeOnDisk(path: string, text: string): Promise<void> {
    await adapter.write(path, text);
    await vault.applyChanges([{ type: 'update', path }]);
  }

  function type(view: MarkdownView, text: string, at = view.getViewData().length): void {
    view.editorView.dispatch({ changes: { from: at, insert: text }, userEvent: 'input.type' });
  }

  return { adapter, vault, workspace, saveErrors, open, writeOnDisk, type };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('MarkdownView', () => {
  it('zeigt die Datei im Editor mit der Struktur, die Themes erwarten', async () => {
    const { open } = await setup({ 'Notiz.md': '# Titel\n\nText' });
    const view = await open('Notiz.md');

    expect(view.getViewData()).toBe('# Titel\n\nText');
    expect(view.getDisplayText()).toBe('Notiz');
    expect(view.getState()).toEqual({ file: 'Notiz.md' });
    const sourceEl = view.contentEl.querySelector('.markdown-source-view.mod-cm6.is-live-preview');
    expect(sourceEl?.querySelector('.cm-editor .cm-content')).not.toBeNull();
    expect(view.containerEl.dataset['type']).toBe('markdown');
  });

  it('speichert kurz nach der letzten Eingabe', async () => {
    vi.useFakeTimers();
    const { adapter, open, type } = await setup({ 'Notiz.md': 'Hallo' });
    const view = await open('Notiz.md');

    type(view, ' Welt');
    await vi.advanceTimersByTimeAsync(SAVE_DELAY - 1);
    expect(await adapter.read('Notiz.md')).toBe('Hallo');

    type(view, '!');
    await vi.advanceTimersByTimeAsync(SAVE_DELAY - 1);
    expect(await adapter.read('Notiz.md')).toBe('Hallo');
    await vi.advanceTimersByTimeAsync(1);
    expect(await adapter.read('Notiz.md')).toBe('Hallo Welt!');
    expect(view.getViewData()).toBe('Hallo Welt!');
  });

  it('speichert Ungespeichertes beim Schließen und beim Dateiwechsel', async () => {
    const { adapter, workspace, open, type } = await setup({ 'a.md': 'A', 'b.md': 'B' });
    const view = await open('a.md');
    type(view, '1');
    const same = await open('b.md');
    expect(same).toBe(view);
    expect(await adapter.read('a.md')).toBe('A1');
    expect(view.getViewData()).toBe('B');

    type(view, '2');
    await workspace.dispose();
    expect(await adapter.read('b.md')).toBe('B2');
  });

  it('übernimmt Änderungen von der Festplatte und behält den Cursor', async () => {
    const { open, writeOnDisk } = await setup({ 'Notiz.md': 'Anfang Ende' });
    const view = await open('Notiz.md');
    view.editorView.dispatch({ selection: { anchor: 'Anfang Ende'.length } });

    await writeOnDisk('Notiz.md', 'Anfang Mitte Ende');
    await vi.waitFor(() => expect(view.getViewData()).toBe('Anfang Mitte Ende'));
    expect(view.editorView.state.selection.main.head).toBe('Anfang Mitte Ende'.length);
  });

  it('schreibt die übernommene Änderung nicht zurück und meldet eigene Schreibvorgänge nicht', async () => {
    vi.useFakeTimers();
    const { adapter, vault, open, type, writeOnDisk } = await setup({ 'Notiz.md': 'A' });
    const view = await open('Notiz.md');
    const modify = vi.spyOn(vault, 'modify');

    await writeOnDisk('Notiz.md', 'B');
    await vi.waitFor(() => expect(view.getViewData()).toBe('B'));
    await vi.advanceTimersByTimeAsync(SAVE_DELAY * 2);
    expect(modify).not.toHaveBeenCalled();

    type(view, 'C');
    await view.save();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY * 2);
    expect(modify).toHaveBeenCalledTimes(1);
    expect(await adapter.read('Notiz.md')).toBe('BC');
    expect(view.getViewData()).toBe('BC');
  });

  it('behält ungespeicherte Eingaben, wenn sich die Datei gleichzeitig ändert', async () => {
    const { adapter, open, type, writeOnDisk } = await setup({ 'Notiz.md': 'A' });
    const view = await open('Notiz.md');
    type(view, 'B');

    await writeOnDisk('Notiz.md', 'X');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(view.getViewData()).toBe('AB');
    await view.save();
    expect(await adapter.read('Notiz.md')).toBe('AB');
  });

  it('folgt dem Umbenennen und schließt den Tab, wenn die Datei gelöscht wird', async () => {
    const { vault, workspace, open } = await setup({ 'Alt.md': 'Text' });
    const view = await open('Alt.md');

    await vault.rename(vault.getFile('Alt.md')!, 'Neu.md');
    expect(view.getDisplayText()).toBe('Neu');
    expect(view.getState()).toEqual({ file: 'Neu.md' });

    await vault.trash(vault.getFile('Neu.md')!);
    await workspace.whenIdle();
    expect(workspace.getLeavesOfType(MARKDOWN_VIEW_TYPE)).toEqual([]);
  });

  it('meldet Fehler beim Speichern und versucht es beim nächsten Mal erneut', async () => {
    const { adapter, saveErrors, open, type } = await setup({ 'Notiz.md': 'A' });
    const view = await open('Notiz.md');
    const write = vi.spyOn(adapter, 'write').mockRejectedValueOnce(new Error('voll'));

    type(view, 'B');
    await view.save();
    expect(saveErrors).toHaveLength(1);
    await view.save();
    expect(write).toHaveBeenCalledTimes(2);
    expect(await adapter.read('Notiz.md')).toBe('AB');
  });

  it('ist ohne Datei nicht bearbeitbar', async () => {
    const { workspace } = await setup({});
    const leaf = workspace.getLeaf();
    await leaf.setViewState({ type: MARKDOWN_VIEW_TYPE, state: { file: 'fehlt.md' } });
    const view = leaf.view as MarkdownView;
    expect(view.getDisplayText()).toBe('Keine Datei');
    expect(view.editorView.state.facet(EditorView.editable)).toBe(false);
  });

  it('hängt den Editor um, wenn der Tab in ein anderes Fenster wandert', async () => {
    const { open } = await setup({ 'Notiz.md': 'Text' });
    const view = await open('Notiz.md');
    const popout = document.implementation.createHTMLDocument('Popout');

    popout.body.append(view.leaf.containerEl);
    view.leaf.syncDocument();

    expect(view.editorView.root).toBe(popout);
  });
});
