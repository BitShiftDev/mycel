import { MemoryVaultAdapter, resourceBaseUrl } from '@mycel/api-v2';
import { Vault as VaultModel } from '@mycel/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Vault } from './vault';

const base = resourceBaseUrl('kennung');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000);
});

afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const model = new VaultModel(
    new MemoryVaultAdapter({
      'Anhänge/Bild 1.png': 'png',
      '.obsidian/plugins/x/logo.png': 'png',
    }),
    { name: 'Test' },
  );
  await model.load();
  const vault = new Vault(model, { resourceBase: base });
  return { model, vault, adapter: vault.adapter };
}

describe('getResourcePath', () => {
  const image = `${base}Anh%C3%A4nge/Bild%201.png`;

  it('answers at once with the modification time from the vault', async () => {
    const { vault, adapter } = await setup();
    expect(adapter.getResourcePath('/Anhänge//Bild 1.png')).toBe(`${image}?1000`);
    expect(vault.getResourcePath(vault.getFileByPath('Anhänge/Bild 1.png')!)).toBe(`${image}?1000`);
  });

  it('changes when the file changes through the vault', async () => {
    const { vault, adapter } = await setup();
    vi.setSystemTime(2_000);
    await vault.modify(vault.getFileByPath('Anhänge/Bild 1.png')!, 'neu');
    expect(adapter.getResourcePath('Anhänge/Bild 1.png')).toBe(`${image}?2000`);
  });

  it('changes right after writing past the model, before the watcher reports it', async () => {
    const { adapter } = await setup();
    vi.setSystemTime(3_000);
    await adapter.writeBinary('Anhänge/Bild 1.png', new ArrayBuffer(4));
    expect(adapter.getResourcePath('Anhänge/Bild 1.png')).toBe(`${image}?3000`);
  });

  it('knows the time of hidden files only after writing them', async () => {
    const { adapter } = await setup();
    const logo = '.obsidian/plugins/x/logo.png';
    expect(adapter.getResourcePath(logo)).toBe(base + logo);

    vi.setSystemTime(4_000);
    await adapter.write(logo, 'neu');
    expect(adapter.getResourcePath(logo)).toBe(`${base}${logo}?4000`);
    await adapter.rename(logo, '.obsidian/plugins/x/neu.png');
    expect(adapter.getResourcePath('.obsidian/plugins/x/neu.png')).toBe(
      `${base}.obsidian/plugins/x/neu.png?4000`,
    );
  });

  it('gives the base for the root and an address for missing files', async () => {
    const { adapter } = await setup();
    expect(adapter.getResourcePath('')).toBe(base);
    expect(adapter.getResourcePath('Fehlt.png')).toBe(`${base}Fehlt.png`);
  });
});
