import { MemoryVaultAdapter, Vault } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import { FOLD_STORE_LIMIT, FoldStore, type FoldStorage } from './fold-store';

function memoryStorage(initial: Record<string, string> = {}): FoldStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => void (data[key] = value),
    removeItem: (key) => void delete data[key],
  };
}

const INFO = { folds: [{ from: 2, to: 5 }], lines: 9 };

async function vaultWith(files: Record<string, string>): Promise<Vault> {
  const vault = new Vault(new MemoryVaultAdapter(files));
  await vault.load();
  return vault;
}

describe('FoldStore', () => {
  it('merkt sich die Faltung je Pfad und schreibt sie in den Speicher', () => {
    const storage = memoryStorage();
    const store = new FoldStore({ storage, key: 'k' });
    store.save('a.md', INFO);
    expect(store.load('a.md')).toEqual(INFO);
    expect(store.load('b.md')).toBeNull();
    expect(new FoldStore({ storage, key: 'k' }).load('a.md')).toEqual(INFO);
  });

  it('entfernt Einträge ohne zugeklappte Bereiche und am Ende den Schlüssel', () => {
    const storage = memoryStorage();
    const store = new FoldStore({ storage, key: 'k' });
    store.save('a.md', INFO);
    store.save('a.md', { folds: [], lines: 9 });
    expect(store.load('a.md')).toBeNull();
    expect(storage.data).toEqual({});
  });

  it('lässt ungültige Bereiche von Plugins einzeln weg', () => {
    const store = new FoldStore();
    store.save('a.md', {
      folds: [{ from: 1, to: 1 }, { from: -1, to: 3 }, { from: 0.5, to: 2 }, INFO.folds[0]!],
      lines: 9,
    });
    expect(store.load('a.md')).toEqual(INFO);
    store.save('b.md', { folds: 'kaputt', lines: 3 } as never);
    expect(store.load('b.md')).toBeNull();
  });

  it('übersteht kaputte Daten im Speicher', () => {
    const broken = new FoldStore({ storage: memoryStorage({ k: '{kein json' }), key: 'k' });
    expect(broken.load('a.md')).toBeNull();
    const mixed = new FoldStore({
      storage: memoryStorage({ k: JSON.stringify({ 'a.md': INFO, 'b.md': 5 }) }),
      key: 'k',
    });
    expect(mixed.load('a.md')).toEqual(INFO);
    expect(mixed.load('b.md')).toBeNull();
  });

  it('behält höchstens FOLD_STORE_LIMIT Notizen und verwirft die ältesten', () => {
    const store = new FoldStore();
    for (let i = 0; i <= FOLD_STORE_LIMIT; i++) store.save(`n${i}.md`, INFO);
    expect(store.load('n0.md')).toBeNull();
    expect(store.load('n1.md')).toEqual(INFO);
    expect(store.load(`n${FOLD_STORE_LIMIT}.md`)).toEqual(INFO);
  });

  it('meldet einen vollen Speicher in der Konsole und behält die Faltung im Speicher', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const store = new FoldStore({ storage, key: 'k' });
    store.save('a.md', INFO);
    expect(store.load('a.md')).toEqual(INFO);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('folgt Umbenennen von Dateien und Ordnern und vergisst gelöschte', async () => {
    const vault = await vaultWith({ 'a.md': '', 'Ordner/b.md': '', 'Ordner/c.md': '' });
    const storage = memoryStorage();
    const store = new FoldStore({ vault, storage, key: 'k' });
    store.save('a.md', INFO);
    store.save('Ordner/b.md', INFO);
    store.save('Ordner/c.md', INFO);
    await vault.rename(vault.getFile('a.md')!, 'z.md');
    await vault.rename(vault.getFolder('Ordner')!, 'Neu');
    expect(store.load('a.md')).toBeNull();
    expect(store.load('z.md')).toEqual(INFO);
    expect(store.load('Neu/b.md')).toEqual(INFO);
    await vault.trash(vault.getFile('Neu/c.md')!);
    expect(store.load('Neu/c.md')).toBeNull();
    expect(Object.keys(JSON.parse(storage.data['k']!) as object).sort()).toEqual([
      'Neu/b.md',
      'z.md',
    ]);
    store.dispose();
    await vault.rename(vault.getFile('z.md')!, 'y.md');
    expect(store.load('z.md')).toEqual(INFO);
  });
});
