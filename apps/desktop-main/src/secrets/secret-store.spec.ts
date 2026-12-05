import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SecretStore, type SecretCipher } from './secret-store';

/** Umkehrbare Ersatz-Verschlüsselung; prüft nur, dass nichts im Klartext in der Datei steht. */
function cipher(available = true): SecretCipher {
  return {
    isAvailable: async () => available,
    encrypt: async (text) => Buffer.from([...Buffer.from(text)].map((byte) => byte ^ 0x5a)),
    decrypt: async (data) => Buffer.from([...data].map((byte) => byte ^ 0x5a)).toString(),
  };
}

describe('SecretStore', () => {
  let dir = '';
  let file = '';
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'mycel-secrets-'));
    file = path.join(dir, 'secrets.json');
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('speichert je Vault verschlüsselt und löscht mit null', async () => {
    const store = new SecretStore(file, cipher());
    await Promise.all([
      store.set({ vault: '/a', id: 'one', value: 'geheim-eins' }),
      store.set({ vault: '/a', id: 'two', value: 'geheim-zwei' }),
      store.set({ vault: '/b', id: 'one', value: 'anderes' }),
    ]);
    expect(await readFile(file, 'utf8')).not.toContain('geheim');
    expect(await new SecretStore(file, cipher()).load('/a')).toEqual({
      persistent: true,
      secrets: { one: 'geheim-eins', two: 'geheim-zwei' },
    });
    await store.set({ vault: '/a', id: 'one', value: null });
    expect((await store.load('/a')).secrets).toEqual({ two: 'geheim-zwei' });
    expect((await store.load('/b')).secrets).toEqual({ one: 'anderes' });
  });

  it('schreibt ohne Schlüsselbund nichts', async () => {
    const store = new SecretStore(file, cipher(false));
    await store.set({ vault: '/a', id: 'one', value: 'geheim' });
    await expect(readFile(file, 'utf8')).rejects.toThrow('ENOENT');
    expect(await store.load('/a')).toEqual({ persistent: false, secrets: {} });
  });

  it('überschreibt eine kaputte Datei nicht', async () => {
    await writeFile(file, 'kein JSON');
    const store = new SecretStore(file, cipher());
    await expect(store.set({ vault: '/a', id: 'one', value: 'x' })).rejects.toThrow();
    expect(await readFile(file, 'utf8')).toBe('kein JSON');
  });
});
