// @vitest-environment jsdom
import { EMPTY_VIEW_TYPE, MemoryVaultAdapter, Vault, WorkspaceLayout } from '@mycel/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { ActiveEditor, type ActiveEditorEvent } from './active-editor';
import { EditorExtensionRegistry } from './editor-extensions';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from './markdown-view';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const extensions = new EditorExtensionRegistry();
  const views = new ViewRegistry();
  views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault, { extensions }));
  views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);
  const active = new ActiveEditor(extensions, { documentDelay: 20 });
  const events: ActiveEditorEvent['type'][] = [];
  active.on((event) => events.push(event.type));
  active.connect(workspace);
  /** Lässt Microtasks laufen, in denen neue Editor-Zustände gemeldet werden. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { workspace, active, events, settle };
}

describe('ActiveEditor', () => {
  it('folgt dem Markdown-Editor im aktiven Inhalts-Tab', async () => {
    const { workspace, active, events, settle } = await setup({
      'a.md': '# Eins',
      'b.md': '# Zwei',
    });
    expect(active.view).toBeNull();

    await workspace.openFile('a.md');
    await settle();
    expect(active.view?.file?.path).toBe('a.md');
    expect(active.text()).toBe('# Eins');

    await workspace.openFile('b.md');
    await settle();
    expect(active.view?.file?.path).toBe('b.md');
    expect(active.metadata()?.headings?.[0]?.heading).toBe('Zwei');
    expect(events.filter((type) => type === 'editor')).toHaveLength(2);
  });

  it('bleibt bei der Notiz, wenn eine Seitenleiste aktiv wird', async () => {
    const { workspace, active, settle } = await setup({ 'a.md': 'Text' });
    await workspace.openFile('a.md');
    const dock = await workspace.ensureDockLeaf('right', EMPTY_VIEW_TYPE);
    workspace.setActiveLeaf(dock);
    await settle();
    expect(active.view?.file?.path).toBe('a.md');
  });

  it('meldet Textänderungen gebündelt und liest den ungespeicherten Text', async () => {
    const { workspace, active, events, settle } = await setup({ 'a.md': '# Alt\n' });
    await workspace.openFile('a.md');
    await settle();
    events.length = 0;

    const view = active.view!;
    view.editorView.dispatch({ changes: { from: 6, insert: '## N' } });
    view.editorView.dispatch({ changes: { from: 10, insert: 'eu' } });
    expect(events).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(events).toEqual(['document']);
    expect(active.metadata()?.headings?.map((heading) => heading.heading)).toEqual(['Alt', 'Neu']);
  });

  it('meldet Cursorbewegungen und Auswahl', async () => {
    const { workspace, active, events, settle } = await setup({ 'a.md': 'Hallo Welt' });
    await workspace.openFile('a.md');
    await settle();
    events.length = 0;

    active.view!.editorView.dispatch({ selection: { anchor: 6, head: 10 } });
    expect(events).toEqual(['selection']);
    expect(active.cursor()).toBe(10);
    expect(active.selections()).toEqual([{ from: 6, to: 10 }]);
    expect(active.selectedText()).toBe('Welt');
  });

  it('springt an eine Stelle', async () => {
    const { workspace, active, settle } = await setup({ 'a.md': 'Eins\nZwei' });
    await workspace.openFile('a.md');
    await settle();
    active.reveal(5);
    expect(active.cursor()).toBe(5);
  });

  it('meldet keinen Editor mehr, wenn der Tab etwas anderes zeigt', async () => {
    const { workspace, active, settle } = await setup({ 'a.md': 'Text' });
    const leaf = await workspace.openFile('a.md');
    await settle();
    await leaf.setViewState({ type: EMPTY_VIEW_TYPE });
    expect(active.view).toBeNull();
    expect(active.text()).toBe('');
    expect(active.metadata()).toBeNull();
  });
});
