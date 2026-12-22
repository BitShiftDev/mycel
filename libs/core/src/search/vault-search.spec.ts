import { describe, expect, it } from 'vitest';
import type { CachedMetadata } from '../metadata/cached-metadata';
import { MetadataCache, type MetadataParser } from '../metadata/metadata-cache';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import { Vault } from '../vault/vault';
import { createInlineSearchBackend } from './search-backend';
import { SearchEngine } from './search-engine';
import { VaultSearch } from './vault-search';

const emptyParser: MetadataParser = { parse: async (): Promise<CachedMetadata> => ({}) };

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter();
  for (const [path, text] of Object.entries(files)) await adapter.write(path, text);
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, { parser: emptyParser });
  const engine = new SearchEngine();
  const search = new VaultSearch(vault, metadataCache, createInlineSearchBackend(engine));
  await metadataCache.initialize();
  const paths = async (query: string) => (await search.search(query)).map((hit) => hit.path);
  return { vault, metadataCache, engine, search, paths };
}

describe('VaultSearch', () => {
  it('nimmt beim ersten Durchlauf des Index alle Notizen auf, andere Dateien nicht', async () => {
    const { engine, paths } = await setup({
      'a.md': 'Sauerteig',
      'Ordner/b.md': 'Weizen und Sauerteig',
      'c.txt': 'Sauerteig',
    });
    expect(engine.size).toBe(2);
    expect(await paths('sauerteig')).toEqual(['Ordner/b.md', 'a.md']);
  });

  it('folgt Änderungen, Umbenennen und Löschen', async () => {
    const { vault, metadataCache, paths } = await setup({ 'a.md': 'alt' });
    const file = vault.getFile('a.md')!;

    await vault.modify(file, 'neu');
    await metadataCache.whenIdle();
    expect(await paths('neu')).toEqual(['a.md']);
    expect(await paths('alt')).toEqual([]);

    await vault.rename(file, 'Archiv/b.md');
    await metadataCache.whenIdle();
    expect(await paths('neu')).toEqual(['Archiv/b.md']);

    await vault.rename(vault.getFile('Archiv/b.md')!, 'Archiv/b.txt');
    await metadataCache.whenIdle();
    expect(await paths('neu')).toEqual([]);

    await vault.rename(vault.getFile('Archiv/b.txt')!, 'Archiv/c.md');
    await metadataCache.whenIdle();
    expect(await paths('neu')).toEqual(['Archiv/c.md']);

    await vault.trash(vault.getFile('Archiv/c.md')!);
    await metadataCache.whenIdle();
    expect(await paths('neu')).toEqual([]);
  });

  it('leert die Suche beim Schließen und meldet sich ab', async () => {
    const { vault, engine, search, metadataCache } = await setup({ 'a.md': 'x' });
    search.dispose();
    expect(engine.size).toBe(0);
    await vault.create('b.md', 'x');
    await metadataCache.whenIdle();
    expect(engine.size).toBe(0);
    expect(await search.search('x')).toEqual([]);
  });

  it('hält den Text von PDFs, bis die Datei geht oder kein PDF mehr ist', async () => {
    const { vault, search, paths } = await setup({ 'Skript.pdf': '', 'Alt.pdf': '', 'n.md': '' });
    search.setPages(vault.getFile('Skript.pdf')!, ['Myzel', 'Hyphen']);
    search.setPages(vault.getFile('Alt.pdf')!, ['Hyphen']);
    expect(await paths('hyphen')).toEqual(['Alt.pdf', 'Skript.pdf']);

    await vault.trash(vault.getFile('Alt.pdf')!);
    await vault.rename(vault.getFile('Skript.pdf')!, 'Uni/Skript 1.pdf');
    expect(await paths('hyphen')).toEqual(['Uni/Skript 1.pdf']);

    await vault.rename(vault.getFile('Uni/Skript 1.pdf')!, 'Uni/Skript 1.bak');
    expect(await paths('hyphen')).toEqual([]);
  });
});
