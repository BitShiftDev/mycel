// @vitest-environment jsdom
import {
  FileRecovery,
  MemorySnapshotStorage,
  MemoryVaultAdapter,
  Vault,
  WorkspaceLayout,
} from '@mycel/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from '../editor/markdown-view';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { restoreAsCopy, restoreSnapshot } from './restore-snapshot';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

async function setup(files: Record<string, string>) {
  const vault = new Vault(new MemoryVaultAdapter(files));
  await vault.load();
  const storage = new MemorySnapshotStorage();
  const recovery = new FileRecovery(vault, storage);
  const views = new ViewRegistry();
  views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault));
  views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);
  const read = (path: string) => vault.adapter.read(path);
  return { vault, workspace, recovery, storage, read, host: { vault, workspace, recovery } };
}

const snapshot = (path: string, data: string) => ({ path, data, time: Date.UTC(2026, 0, 2, 12) });

describe('restoreSnapshot', () => {
  it('sichert den heutigen Stand, schreibt den alten und lässt sich zurücknehmen', async () => {
    const { host, read, storage } = await setup({ 'A.md': 'heute' });
    const { changes } = await restoreSnapshot(host, snapshot('A.md', 'früher'));
    expect(await read('A.md')).toBe('früher');
    expect((await storage.list('A.md'))[0]?.data).toBe('heute');
    expect(await changes.undo()).toEqual([]);
    expect(await read('A.md')).toBe('heute');
  });

  it('schreibt durch einen offenen Editor, auch über Ungespeichertes', async () => {
    const { host, workspace, read, storage } = await setup({ 'A.md': 'heute' });
    const view = (await workspace.openFile('A.md')).view as MarkdownView;
    view.setViewData('ungespeichert');
    await restoreSnapshot(host, snapshot('A.md', 'früher'));
    expect(view.getViewData()).toBe('früher');
    expect(await read('A.md')).toBe('früher');
    expect((await storage.list('A.md')).map((item) => item.data)).toContain('ungespeichert');
  });

  it('legt eine gelöschte Datei wieder an', async () => {
    const { host, vault, read } = await setup({});
    const { changes } = await restoreSnapshot(host, snapshot('Weg/A.md', 'früher'));
    expect(await read('Weg/A.md')).toBe('früher');
    await changes.undo();
    expect(vault.getFile('Weg/A.md')).toBeNull();
  });

  it('nimmt nichts zurück, was seither geändert wurde', async () => {
    const { host, vault, read } = await setup({ 'A.md': 'heute' });
    const { file, changes } = await restoreSnapshot(host, snapshot('A.md', 'früher'));
    await vault.modify(file, 'weitergeschrieben');
    expect(await changes.undo()).toEqual(['A.md']);
    expect(await read('A.md')).toBe('weitergeschrieben');
  });
});

describe('restoreAsCopy', () => {
  it('legt Kopien neben das Original, ohne etwas zu überschreiben', async () => {
    const { vault, read } = await setup({ 'Ordner/A.md': 'heute' });
    const first = await restoreAsCopy(vault, snapshot('Ordner/A.md', 'früher'));
    const second = await restoreAsCopy(vault, snapshot('Ordner/A.md', 'früher'));
    expect(first.path).toMatch(/^Ordner\/A \(Stand 2026-01-02 \d\d\.00\)\.md$/);
    expect(second.path).toBe(first.path.replace('.md', ' 2.md'));
    expect(await read('Ordner/A.md')).toBe('heute');
  });
});
