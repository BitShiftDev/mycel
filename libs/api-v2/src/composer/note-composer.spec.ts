// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from '../editor/markdown-view';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { extractSelection, mergeNotes, type ExtractOptions } from './note-composer';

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
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const views = new ViewRegistry();
  views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault));
  views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);
  const file = (path: string) => {
    const found = vault.getFile(path);
    if (!found) throw new Error(`${path} fehlt`);
    return found;
  };
  const read = (path: string) => vault.adapter.read(path);
  const contents = async () =>
    Object.fromEntries(
      await Promise.all(
        vault
          .files()
          .map((item) => item.path)
          .sort()
          .map(async (path) => [path, await read(path)] as const),
      ),
    );
  return {
    vault,
    workspace,
    metadataCache,
    file,
    read,
    contents,
    host: { vault, workspace, metadataCache },
  };
}

const options: ExtractOptions = {
  settings: { replacementText: 'link', template: '' },
  formats: { dateFormat: 'YYYY-MM-DD', timeFormat: 'HH:mm' },
};

describe('mergeNotes', () => {
  const files = {
    'Ziel.md': 'Ziel, siehe [[Quelle#Teil]].\n',
    'Ordner/Quelle.md': '---\ntags: [q]\n---\n## Teil\nzurück zu [[Ziel]] und [[Quelle]]\n',
    'Leser.md': '[[Quelle|so]] und ![[Quelle#Teil]]\n',
  };

  it('führt zusammen, lenkt Verweise um und legt die Quelle in den Papierkorb', async () => {
    const { host, file, contents } = await setup(files);
    const result = await mergeNotes(host, file('Ordner/Quelle.md'), file('Ziel.md'));
    expect(result.relinked).toBe(1);
    expect(await contents()).toEqual({
      'Leser.md': '[[Ziel|so]] und ![[Ziel#Teil]]\n',
      'Ziel.md':
        '---\ntags:\n  - q\n---\nZiel, siehe [[#Teil]].\n\n## Teil\nzurück zu [[Ziel]] und [[Ziel]]\n',
    });

    expect(await result.changes.undo()).toEqual([]);
    expect(await contents()).toEqual(files);
  });

  it('arbeitet mit dem Stand offener Editoren', async () => {
    const { host, workspace, file, read } = await setup({ 'A.md': 'a', 'B.md': 'b' });
    const view = (await workspace.openFile('B.md')).view as MarkdownView;
    view.setViewData('b, ungespeichert');
    await mergeNotes(host, file('A.md'), file('B.md'), { prepend: true });
    expect(await read('B.md')).toBe('a\n\nb, ungespeichert\n');
    expect(view.getViewData()).toBe('a\n\nb, ungespeichert\n');
  });

  it('ändert nichts, wenn sich Eigenschaften nicht zusammenführen lassen', async () => {
    const broken = { 'A.md': '---\nx: 1\n---\na', 'B.md': '---\n: [\n---\nb', 'C.md': '[[A]]' };
    const { host, file, contents } = await setup(broken);
    await expect(mergeNotes(host, file('A.md'), file('B.md'))).rejects.toThrow();
    expect(await contents()).toEqual(broken);
  });

  it('lehnt eine Notiz als eigenes Ziel ab', async () => {
    const { host, file } = await setup({ 'A.md': 'a' });
    await expect(mergeNotes(host, file('A.md'), file('A.md'))).rejects.toThrow(/sich selbst/);
  });
});

describe('extractSelection', () => {
  const text = 'Anfang [[#Teil]]\n## Teil\nInhalt, siehe [[#Rest]]\n## Rest\nEnde\n';
  const files = { 'Ordner/Quelle.md': text, 'Leser.md': '[[Quelle#Teil]] [[Quelle#Rest]]\n' };
  const range = { from: text.indexOf('## Teil'), to: text.indexOf('## Rest') };

  it('legt die Auswahl neben die Quelle und zieht Verweise nach', async () => {
    const { host, file, contents } = await setup(files);
    const result = await extractSelection(
      host,
      file('Ordner/Quelle.md'),
      range,
      { name: 'Neu' },
      options,
    );
    expect(result.file.path).toBe('Ordner/Neu.md');
    expect(await contents()).toEqual({
      'Leser.md': '[[Neu#Teil]] [[Quelle#Rest]]\n',
      'Ordner/Neu.md': '## Teil\nInhalt, siehe [[Quelle#Rest]]\n',
      'Ordner/Quelle.md': 'Anfang [[Neu#Teil]]\n[[Neu]]## Rest\nEnde\n',
    });
    expect(await result.changes.undo()).toEqual([]);
    expect(await contents()).toEqual(files);
  });

  it('hängt an eine vorhandene Notiz an und bettet ein', async () => {
    const { host, file, read } = await setup({ 'A.md': 'eins zwei', 'B.md': 'b\n' });
    await extractSelection(
      host,
      file('A.md'),
      { from: 5, to: 9 },
      { file: file('B.md') },
      {
        ...options,
        settings: { replacementText: 'embed', template: '' },
      },
    );
    expect(await read('A.md')).toBe('eins ![[B]]');
    expect(await read('B.md')).toBe('b\n\nzwei\n');
  });

  it('nutzt die Vorlage und meldet eine fehlende', async () => {
    const { host, file, read, vault } = await setup({
      'A.md': 'eins',
      'Vorlagen/V.md': '# {{title}}\n\n{{content}}\n',
    });
    const missing = { ...options, settings: { replacementText: 'none' as const, template: 'X' } };
    await expect(
      extractSelection(host, file('A.md'), { from: 0, to: 4 }, { name: 'N' }, missing),
    ).rejects.toThrow(/Vorlage/);
    expect(vault.getFile('N.md')).toBeNull();
    await extractSelection(
      host,
      file('A.md'),
      { from: 0, to: 4 },
      { name: 'N' },
      {
        ...options,
        settings: { replacementText: 'none', template: 'Vorlagen/V' },
      },
    );
    expect(await read('N.md')).toBe('# N\n\neins\n');
    expect(await read('A.md')).toBe('');
  });

  it('lehnt leere Auswahl und unbrauchbare Namen ab', async () => {
    const { host, file } = await setup({ 'A.md': 'eins' });
    await expect(
      extractSelection(host, file('A.md'), { from: 1, to: 1 }, { name: 'N' }, options),
    ).rejects.toThrow(/ausgewählt/);
    await expect(
      extractSelection(host, file('A.md'), { from: 0, to: 4 }, { name: 'a:b' }, options),
    ).rejects.toThrow(/nicht erlaubt/);
  });
});
