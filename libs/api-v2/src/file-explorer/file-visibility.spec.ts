import { MemoryVaultAdapter, Vault, VaultConfig } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import { ViewRegistry } from '../views/view-registry';
import { FileVisibility, fileVisibilityFromJson, normalizeExtension } from './file-visibility';

async function setup(files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const config = new VaultConfig(adapter);
  await config.load();
  const views = new ViewRegistry();
  views.registerExtensions(['md'], 'markdown');
  const visibility = new FileVisibility({ views, config });
  return { adapter, vault, config, views, visibility };
}

describe('fileVisibilityFromJson', () => {
  it('falls back to the defaults and cleans the extensions', () => {
    expect(fileVisibilityFromJson({})).toEqual({ showAllFiles: false, shownExtensions: [] });
    expect(
      fileVisibilityFromJson({ showAllFiles: 'ja', shownExtensions: ['.DOCX', 'csv', 3, 'csv'] }),
    ).toEqual({ showAllFiles: false, shownExtensions: ['csv', 'docx'] });
  });

  it('normalizes extensions', () => {
    expect(normalizeExtension(' ..Txt ')).toBe('txt');
  });
});

describe('FileVisibility', () => {
  it('shows notes, media and formats with a view, hides the rest', async () => {
    const { vault, visibility } = await setup({
      'a.md': '',
      'Bild.PNG': '',
      'Ton.mp3': '',
      'Bericht.docx': '',
      Makefile: '',
    });
    const shown = vault
      .files()
      .filter((file) => visibility.isShown(file))
      .map((file) => file.path);
    expect(shown.sort()).toEqual(['Bild.PNG', 'Ton.mp3', 'a.md']);
    expect(visibility.isSupported('toString')).toBe(false);
  });

  it('counts the formats in the vault, the most frequent first', async () => {
    const { vault, visibility } = await setup({
      'a.md': '',
      'b.md': '',
      'x.docx': '',
      'y.csv': '',
      'z.CSV': '',
      README: '',
    });
    await visibility.setExtensionShown('csv', true);
    expect(visibility.extensionsIn(vault)).toEqual([
      { extension: 'csv', count: 2, supported: false, shown: true },
      { extension: 'md', count: 2, supported: true, shown: true },
      { extension: '', count: 1, supported: false, shown: false },
      { extension: 'docx', count: 1, supported: false, shown: false },
    ]);
  });

  it('writes only to its own file and reports changes', async () => {
    const { adapter, views, visibility } = await setup({ 'x.docx': '' });
    const listener = vi.fn();
    const stop = visibility.onChange(listener);

    await visibility.setExtensionShown('DOCX', true);
    await visibility.setShowAllFiles(true);
    expect(JSON.parse(await adapter.read('.mycel/file-explorer.json'))).toEqual({
      shownExtensions: ['docx'],
      showAllFiles: true,
    });
    expect(await adapter.stat('.obsidian/file-explorer.json')).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);

    const registration = views.registerExtensions(['excalidraw'], 'excalidraw');
    registration.dispose();
    views.unregisterExtensions(['gibt-es-nicht']);
    expect(listener).toHaveBeenCalledTimes(4);

    stop();
    await visibility.setShowAllFiles(false);
    expect(listener).toHaveBeenCalledTimes(4);
  });
});
