import { describe, expect, it } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import { listSnippets, listThemes, snippetPath, themeCssPath } from './css-files';

describe('listThemes', () => {
  it('lists folders with theme.css and names them by folder', async () => {
    const adapter = new MemoryVaultAdapter({
      '.obsidian/themes/Mond/theme.css': '',
      '.obsidian/themes/Mond/manifest.json': JSON.stringify({
        name: 'Anderer Name',
        version: '1.2.0',
        author: 'Jemand',
        fundingUrl: { a: 1 },
      }),
      '.obsidian/themes/alt/theme.css': '',
      '.obsidian/themes/alt/manifest.json': '{ kaputt',
      '.obsidian/themes/leer/manifest.json': '{}',
    });

    expect(await listThemes(adapter, '.obsidian')).toEqual([
      { name: 'alt', manifest: { name: 'alt' } },
      { name: 'Mond', manifest: { name: 'Mond', version: '1.2.0', author: 'Jemand' } },
    ]);
  });

  it('returns nothing without a themes folder', async () => {
    expect(await listThemes(new MemoryVaultAdapter(), '.obsidian')).toEqual([]);
  });
});

describe('listSnippets', () => {
  it('lists .css files without extension, sorted by name', async () => {
    const adapter = new MemoryVaultAdapter({
      '.obsidian/snippets/b10.css': '',
      '.obsidian/snippets/b9.css': '',
      '.obsidian/snippets/b2.CSS': '',
      '.obsidian/snippets/A.css': '',
      '.obsidian/snippets/notiz.md': '',
      '.obsidian/snippets/.versteckt.css': '',
      '.obsidian/snippets/unter/x.css': '',
    });

    expect(await listSnippets(adapter, '.obsidian')).toEqual(['A', 'b9', 'b10']);
  });
});

describe('paths', () => {
  it('builds the paths below the config folder', () => {
    expect(themeCssPath('.obsidian', 'Mond')).toBe('.obsidian/themes/Mond/theme.css');
    expect(snippetPath('.obsidian', 'breit')).toBe('.obsidian/snippets/breit.css');
  });
});
