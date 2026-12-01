import { PLUGIN_TRUST_KEY, StoredPluginTrust } from './plugin-trust';

/** Minimaler `Storage` für Tests, unabhängig vom `localStorage` der Testumgebung. */
export class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();
  get length(): number {
    return this.items.size;
  }
  clear(): void {
    this.items.clear();
  }
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
}

describe('StoredPluginTrust', () => {
  it('starts undecided and untrusted', () => {
    const trust = new StoredPluginTrust(new MemoryStorage(), '/vaults/A');
    expect(trust.isTrusted()).toBe(false);
    expect(trust.isDecided()).toBe(false);
  });

  it('remembers the answer per vault folder', () => {
    const storage = new MemoryStorage();
    new StoredPluginTrust(storage, '/vaults/A').setTrusted(true);
    new StoredPluginTrust(storage, '/vaults/B').setTrusted(false);

    expect(new StoredPluginTrust(storage, '/vaults/A').isTrusted()).toBe(true);
    const other = new StoredPluginTrust(storage, '/vaults/B');
    expect(other.isTrusted()).toBe(false);
    expect(other.isDecided()).toBe(true);
    expect(JSON.parse(storage.getItem(PLUGIN_TRUST_KEY)!)).toEqual({
      '/vaults/A': true,
      '/vaults/B': false,
    });
  });

  it('treats a broken entry as undecided instead of trusting', () => {
    const storage = new MemoryStorage();
    storage.setItem(PLUGIN_TRUST_KEY, '{ kaputt');
    const trust = new StoredPluginTrust(storage, '/vaults/A');
    expect(trust.isTrusted()).toBe(false);
    expect(trust.isDecided()).toBe(false);
  });

  it('works without storage and then never trusts', () => {
    const trust = new StoredPluginTrust(null, '/vaults/A');
    trust.setTrusted(true);
    expect(trust.isTrusted()).toBe(false);
  });
});
