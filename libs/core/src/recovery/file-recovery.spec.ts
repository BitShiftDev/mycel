import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import { Vault } from '../vault/vault';
import { fileRecoverySettingsFromJson, FileRecovery } from './file-recovery';
import { MemorySnapshotStorage } from './snapshot-storage';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

beforeEach(() => vi.useFakeTimers({ now: 1_000_000_000_000 }));
afterEach(() => vi.useRealTimers());

async function setup(files: Record<string, string>) {
  const vault = new Vault(new MemoryVaultAdapter(files));
  await vault.load();
  const storage = new MemorySnapshotStorage();
  const recovery = new FileRecovery(vault, storage);
  const file = (path: string) => {
    const found = vault.getFile(path);
    if (!found) throw new Error(`${path} fehlt`);
    return found;
  };
  const texts = async (path: string) => (await recovery.list(path)).map((item) => item.data);
  const write = async (path: string, data: string) => {
    await vault.modify(file(path), data);
    await recovery.whenIdle();
  };
  return { vault, storage, recovery, file, texts, write };
}

describe('fileRecoverySettingsFromJson', () => {
  it('liest Zahlen und Zahlentexte und begrenzt sie', () => {
    expect(fileRecoverySettingsFromJson({})).toEqual({ intervalMinutes: 5, keepDays: 7 });
    expect(fileRecoverySettingsFromJson({ intervalMinutes: '10', keepDays: 0 })).toEqual({
      intervalMinutes: 10,
      keepDays: 1,
    });
    expect(fileRecoverySettingsFromJson({ intervalMinutes: 'oft', keepDays: null })).toEqual({
      intervalMinutes: 5,
      keepDays: 7,
    });
  });
});

describe('FileRecovery', () => {
  it('sichert sofort und speichert gleiche Stände nicht doppelt', async () => {
    const { recovery, texts } = await setup({ 'A.md': 'eins', 'Bild.png': 'x' });
    expect(await recovery.capture('A.md')).toBe(true);
    expect(await recovery.capture('A.md')).toBe(false);
    expect(await recovery.capture('Bild.png')).toBe(false);
    expect(await recovery.capture('Fehlt.md')).toBe(false);
    expect(await texts('A.md')).toEqual(['eins']);
  });

  it('hält den Abstand ein und holt die letzte Änderung nach', async () => {
    const { recovery, write, texts } = await setup({ 'A.md': 'eins' });
    await recovery.capture('A.md');
    await write('A.md', 'zwei');
    await write('A.md', 'drei');
    expect(await texts('A.md')).toEqual(['eins']);
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(await texts('A.md')).toEqual(['drei', 'eins']);
  });

  it('sichert die erste Änderung einer unbekannten Datei sofort', async () => {
    const { write, texts } = await setup({ 'A.md': 'eins' });
    await write('A.md', 'zwei');
    expect(await texts('A.md')).toEqual(['zwei']);
  });

  it('behält gemerkte Änderungen, wenn die Datei gelöscht wird', async () => {
    const { vault, recovery, file, write, texts } = await setup({ 'A.md': 'eins' });
    await recovery.capture('A.md');
    await write('A.md', 'zwei');
    await vault.trash(file('A.md'));
    expect(await texts('A.md')).toEqual(['zwei', 'eins']);
    expect(await recovery.files()).toMatchObject([{ path: 'A.md', count: 2, exists: false }]);
  });

  it('folgt Umbenennungen', async () => {
    const { vault, recovery, file, texts } = await setup({ 'A.md': 'eins' });
    await recovery.capture('A.md');
    await vault.rename(file('A.md'), 'Ordner/B.md');
    expect(await texts('A.md')).toEqual([]);
    expect(await texts('Ordner/B.md')).toEqual(['eins']);
  });

  it('entfernt Snapshots nach der Aufbewahrungsfrist', async () => {
    const { recovery, write, texts } = await setup({ 'A.md': 'eins' });
    await recovery.capture('A.md');
    await vi.advanceTimersByTimeAsync(8 * DAY);
    await write('A.md', 'zwei');
    expect(await recovery.prune()).toBe(1);
    expect(await texts('A.md')).toEqual(['zwei']);
  });

  it('speichert beim Schließen, was noch wartet', async () => {
    const { recovery, storage, write } = await setup({ 'A.md': 'eins' });
    await recovery.capture('A.md');
    await write('A.md', 'zwei');
    await recovery.dispose();
    expect((await storage.latest('A.md'))?.data).toBe('zwei');
  });

  it('meldet Fehler der Ablage, statt abzubrechen', async () => {
    const vault = new Vault(new MemoryVaultAdapter({ 'A.md': 'eins' }));
    await vault.load();
    const storage = new MemorySnapshotStorage();
    storage.put = () => Promise.reject(new Error('voll'));
    const errors: unknown[] = [];
    const recovery = new FileRecovery(vault, storage, { onError: (error) => errors.push(error) });
    expect(await recovery.capture('A.md')).toBe(false);
    expect(errors).toHaveLength(1);
  });
});
