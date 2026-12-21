// @vitest-environment jsdom
import { ensureSyntaxTree } from '@codemirror/language';
import { MemoryVaultAdapter, Vault, WorkspaceLayout } from '@mycel/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { FoldStore } from './fold-store';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from './markdown-view';

beforeAll(() => {
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => {
  document.body.replaceChildren();
});

const NOTE = '# Eins\nText\n## Zwei\n- a\n  - b\n# Drei\nEnde';

async function setup(files: Record<string, string>) {
  const vault = new Vault(new MemoryVaultAdapter(files));
  await vault.load();
  const folds = new FoldStore({ vault });
  const views = new ViewRegistry();
  views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault, { folds }));
  views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);

  async function open(path: string): Promise<MarkdownView> {
    const leaf = await workspace.openFile(path);
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) throw new Error('Keine MarkdownView');
    ensureSyntaxTree(view.editorView.state, view.editorView.state.doc.length, 5000);
    return view;
  }

  return { vault, folds, workspace, open };
}

describe('MarkdownView: Falten', () => {
  it('merkt sich zugeklappte Abschnitte je Notiz', async () => {
    const { folds, open } = await setup({ 'a.md': NOTE });
    const view = await open('a.md');
    view.editorView.dispatch({ selection: { anchor: NOTE.indexOf('Ende') } });
    expect(await view.toggleFold()).toBe(true);
    expect(folds.load('a.md')).toEqual({ folds: [{ from: 5, to: 6 }], lines: 7 });
    expect(await view.unfoldAll()).toBe(true);
    expect(folds.load('a.md')).toBeNull();
  });

  it('klappt beim Öffnen wieder zu, was zu war', async () => {
    const { folds, open } = await setup({ 'a.md': NOTE, 'b.md': 'x' });
    folds.save('a.md', { folds: [{ from: 2, to: 4 }], lines: 7 });
    const view = await open('a.md');
    expect(view.getFoldInfo()).toEqual({ folds: [{ from: 2, to: 4 }], lines: 7 });
    await view.setState({ file: 'b.md' });
    expect(view.getFoldInfo().folds).toEqual([]);
    await view.setState({ file: 'a.md' });
    expect(view.getFoldInfo().folds).toEqual([{ from: 2, to: 4 }]);
  });

  it('lässt die Notiz offen, wenn sich die Zeilenzahl geändert hat', async () => {
    const { folds, open } = await setup({ 'a.md': NOTE });
    folds.save('a.md', { folds: [{ from: 2, to: 4 }], lines: 8 });
    const view = await open('a.md');
    expect(view.getFoldInfo().folds).toEqual([]);
  });

  it('speichert die verschobenen Zeilen beim Schließen', async () => {
    const { folds, open } = await setup({ 'a.md': NOTE });
    const view = await open('a.md');
    view.applyFoldInfo({ folds: [{ from: 5, to: 6 }], lines: 7 });
    view.editorView.dispatch({ changes: { from: 0, insert: 'Neu\n' }, userEvent: 'input.type' });
    view.leaf.detach();
    await Promise.resolve();
    expect(folds.load('a.md')).toEqual({ folds: [{ from: 6, to: 7 }], lines: 8 });
  });

  it('klappt alles zu und wieder auf, nur beim Bearbeiten', async () => {
    const { open } = await setup({ 'a.md': NOTE });
    const view = await open('a.md');
    expect(await view.foldAll()).toBe(true);
    expect(view.getFoldInfo().folds).toEqual([
      { from: 0, to: 4 },
      { from: 5, to: 6 },
    ]);
    expect(await view.unfoldAll()).toBe(true);
    expect(await view.unfoldAll()).toBe(false);
  });
});
