import { MemoryVaultAdapter, MetadataCache, Vault, VaultConfig } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { describe, expect, it, vi } from 'vitest';
import { Properties, propertyTypeInfo } from './properties';

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const config = new VaultConfig(adapter);
  await config.load();
  return { vault, config, properties: new Properties({ config, metadataCache }) };
}

describe('Properties', () => {
  it('sammelt die Eigenschaften des Vaults samt Typen', async () => {
    const { properties } = await setup({
      'a.md': '---\nfrist: 2026-12-03\nstatus:\n---\n',
      'b.md': '---\nstatus: offen\n---\n',
      '.obsidian/types.json': JSON.stringify({ types: { seiten: 'number' } }),
    });

    expect(properties.all().get('frist')).toEqual({ name: 'frist', type: 'date', count: 1 });
    expect(properties.all().get('status')).toMatchObject({ type: 'text', count: 2 });
    expect(properties.typeOf('Seiten')).toBe('number');
    expect(properties.typeOf('neu', true)).toBe('checkbox');
    expect(properties.typeOf('neu')).toBe('text');
    expect(properties.canChangeType('Tags')).toBe(false);
  });

  it('richtet sich bei Datum mit und ohne Uhrzeit nach dem Wert, außer der Typ ist festgelegt', async () => {
    const { properties } = await setup({
      'a.md': '---\nscheduled: 2026-12-26\n---\n',
      'b.md': '---\nscheduled: 2026-12-26\n---\n',
      'c.md': '---\nscheduled: 2026-12-27T15:00\n---\n',
    });

    expect(properties.typeOf('scheduled')).toBe('date');
    expect(properties.typeOf('scheduled', '2026-12-27T15:00')).toBe('datetime');
    expect(properties.typeOf('scheduled', 'bald')).toBe('date');

    await properties.setType('scheduled', 'date');
    expect(properties.typeOf('scheduled', '2026-12-27T15:00')).toBe('date');
  });

  it('meldet geänderte Typen und folgt dem Index', async () => {
    const { vault, properties } = await setup({ 'a.md': 'Text' });
    const listener = vi.fn();
    properties.onChange(listener);

    await properties.setType('frist', 'date');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(properties.typeOf('frist')).toBe('date');

    expect(properties.all().has('farbe')).toBe(false);
    await vault.create('b.md', '---\nfarbe: blau\n---\n');
    await vi.waitFor(() => expect(properties.all().get('farbe')?.count).toBe(1));
  });

  it('liest die Darstellung aus app.json', async () => {
    const { properties } = await setup({
      '.obsidian/app.json': JSON.stringify({ propertiesInDocument: 'source' }),
    });
    expect(properties.documentDisplay).toBe('source');
  });

  it('benennt Typen für die Typauswahl', () => {
    expect(propertyTypeInfo('number').name).toBe('Zahl');
    expect(propertyTypeInfo('eigener-typ')).toEqual({
      type: 'eigener-typ',
      name: 'eigener-typ',
      icon: 'type',
    });
  });
});
