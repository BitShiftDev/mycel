import { describe, expect, it } from 'vitest';
import { MemoryVaultAdapter, Vault } from '@mycel/core';
import {
  DEFAULT_TEMPLATE_DATE_FORMAT,
  DEFAULT_TEMPLATE_TIME_FORMAT,
  findTemplateFile,
  listTemplateFiles,
  templatesSettingsFromJson,
} from './templates-settings';

async function vaultWith(files: Record<string, string>) {
  const vault = new Vault(new MemoryVaultAdapter(files), { name: 'Test' });
  await vault.load();
  return vault;
}

describe('templatesSettingsFromJson', () => {
  it('reads templates.json and falls back to defaults', () => {
    expect(templatesSettingsFromJson({})).toEqual({
      folder: '',
      dateFormat: DEFAULT_TEMPLATE_DATE_FORMAT,
      timeFormat: DEFAULT_TEMPLATE_TIME_FORMAT,
    });
    expect(
      templatesSettingsFromJson({ folder: 'Vorlagen/', dateFormat: 'DD.MM.YYYY', timeFormat: '' }),
    ).toEqual({ folder: 'Vorlagen', dateFormat: 'DD.MM.YYYY', timeFormat: 'HH:mm' });
  });
});

describe('template files', () => {
  it('lists notes in the folder and its subfolders only', async () => {
    const vault = await vaultWith({
      'Vorlagen/Tag.md': '',
      'Vorlagen/Projekt/Start.md': '',
      'Vorlagen/Bild.png': '',
      'Vorlagen-alt/Alt.md': '',
      'Notiz.md': '',
    });
    expect(listTemplateFiles(vault, 'Vorlagen').map((file) => file.path)).toEqual([
      'Vorlagen/Projekt/Start.md',
      'Vorlagen/Tag.md',
    ]);
    expect(listTemplateFiles(vault, '')).toHaveLength(4);
  });

  it('finds a template with or without extension', async () => {
    const vault = await vaultWith({ 'Vorlagen/Tag.md': '' });
    expect(findTemplateFile(vault, 'Vorlagen/Tag')?.path).toBe('Vorlagen/Tag.md');
    expect(findTemplateFile(vault, '/Vorlagen/Tag.md')?.path).toBe('Vorlagen/Tag.md');
    expect(findTemplateFile(vault, 'Vorlagen/Fehlt')).toBeNull();
    expect(findTemplateFile(vault, ' ')).toBeNull();
  });
});
