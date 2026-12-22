import { MemoryVaultAdapter, Vault } from '@mycel/api-v2';
import type { VaultFile } from '@mycel/core';
import { PdfSearchIndex } from './pdf-search-index';
import type { PdfTextStore, StoredPdfText } from './pdf-text-store';

function memoryStore(texts = new Map<string, StoredPdfText>()) {
  const store: PdfTextStore = {
    load: async () => new Map(texts),
    save: async (path, text) => void texts.set(path, text),
    delete: async (paths) => paths.forEach((path) => texts.delete(path)),
    close: () => {},
  };
  return { store, texts };
}

async function setup(
  files: Record<string, string>,
  texts?: (vault: Vault) => Map<string, StoredPdfText>,
) {
  const vault = new Vault(new MemoryVaultAdapter(files));
  await vault.load();
  const { store, texts: stored } = memoryStore(texts?.(vault));
  const indexed: [string, readonly string[]][] = [];
  const read = vi.fn(async (data: ArrayBuffer): Promise<string[] | null> => {
    const text = new TextDecoder().decode(data);
    return text === 'kaputt' ? null : text.split('|');
  });
  const onProgress = vi.fn();
  const index = new PdfSearchIndex({
    vault,
    search: { setPages: (file: VaultFile, pages) => void indexed.push([file.path, pages]) },
    store,
    read,
    idle: async () => {},
    onProgress,
    onError: (error) => {
      throw error;
    },
  });
  return { vault, index, indexed, stored, read, onProgress };
}

describe('PdfSearchIndex', () => {
  it('liest alle PDFs und merkt sich ihren Text', async () => {
    const { index, indexed, stored, onProgress } = await setup({
      'a.pdf': 'eins|zwei',
      'b.PDF': 'kaputt',
      'c.md': 'Notiz',
    });
    await index.start();
    expect(indexed).toEqual([
      ['a.pdf', ['eins', 'zwei']],
      ['b.PDF', []],
    ]);
    // Auch Unlesbares steht darin, sonst versuchte es jeder Start neu.
    expect([...stored.keys()]).toEqual(['a.pdf', 'b.PDF']);
    expect(onProgress.mock.calls[0]).toEqual([2]);
    expect(onProgress.mock.lastCall).toEqual([0]);
  });

  it('liest nur, was sich seit dem letzten Mal geändert hat', async () => {
    const { index, indexed, stored, read } = await setup(
      { 'alt.pdf': 'alt', 'neu.pdf': 'neu' },
      (vault) => {
        const { mtime, size } = vault.getFile('alt.pdf')!.stat;
        return new Map([
          ['alt.pdf', { mtime, size, pages: ['gemerkt'] }],
          ['neu.pdf', { mtime: 1, size: 1, pages: ['veraltet'] }],
          ['weg.pdf', { mtime: 1, size: 1, pages: ['gelöscht'] }],
        ]);
      },
    );
    await index.start();
    expect(read).toHaveBeenCalledOnce();
    expect(indexed).toEqual([
      ['alt.pdf', ['gemerkt']],
      ['neu.pdf', ['neu']],
    ]);
    expect([...stored.keys()].sort()).toEqual(['alt.pdf', 'neu.pdf']);
  });

  it('folgt neuen, umbenannten und gelöschten Dateien', async () => {
    const { vault, index, indexed, stored } = await setup({ 'a.pdf': 'eins' });
    await index.start();
    const bytes = new TextEncoder().encode('zwei');
    const added = await vault.createBinary('b.pdf', bytes.buffer);
    await index.whenIdle();
    expect(indexed.at(-1)).toEqual(['b.pdf', ['zwei']]);

    await vault.rename(added, 'c.pdf');
    await index.whenIdle();
    expect([...stored.keys()].sort()).toEqual(['a.pdf', 'c.pdf']);

    await vault.trash(vault.getFile('a.pdf')!);
    await index.whenIdle();
    expect([...stored.keys()]).toEqual(['c.pdf']);

    index.dispose();
    await vault.createBinary('d.pdf', bytes.buffer);
    await index.whenIdle();
    expect(stored.has('d.pdf')).toBe(false);
  });
});
