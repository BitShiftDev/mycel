import type { RecentVault } from '@mycel/core';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { folderExists, withFolderState, type StatFolder } from './recent-folders';

const directory = { isDirectory: () => true };
const file = { isDirectory: () => false };

function failing(code: string): StatFolder {
  return () => Promise.reject(Object.assign(new Error(code), { code }));
}

describe('folderExists', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'mycel-folders-'));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await rm(dir, { recursive: true, force: true });
  });

  it('finds a folder, misses a deleted one and a file in its place', async () => {
    const note = path.join(dir, 'Notiz.md');
    await writeFile(note, 'x');

    await expect(folderExists(dir)).resolves.toBe(true);
    await expect(folderExists(path.join(dir, 'fehlt'))).resolves.toBe(false);
    await expect(folderExists(note)).resolves.toBe(false);
    await expect(folderExists(path.join(note, 'darunter'))).resolves.toBe(false);
  });

  it('only calls a folder missing when the system says so', async () => {
    await expect(folderExists('/x', { stat: async () => directory })).resolves.toBe(true);
    await expect(folderExists('/x', { stat: async () => file })).resolves.toBe(false);
    await expect(folderExists('/x', { stat: failing('ENOENT') })).resolves.toBe(false);
    await expect(folderExists('/x', { stat: failing('ENOTDIR') })).resolves.toBe(false);
    // Keine Berechtigung ist nicht „fehlt“: Das Öffnen soll den echten Grund nennen.
    await expect(folderExists('/x', { stat: failing('EACCES') })).resolves.toBe(true);
    await expect(folderExists('/x', { stat: failing('EIO') })).resolves.toBe(true);
  });

  it('treats a folder that does not answer in time as present', async () => {
    vi.useFakeTimers();
    const hanging: StatFolder = () => new Promise(() => undefined);

    const result = folderExists('/netz/vault', { stat: hanging, timeoutMs: 500 });
    await vi.advanceTimersByTimeAsync(499);
    let settled = false;
    void result.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toBe(true);
  });

  it('does not leave a timer behind when the answer comes first', async () => {
    vi.useFakeTimers();
    await folderExists('/x', { stat: async () => directory });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('withFolderState', () => {
  it('checks all folders at once, so one hanging folder delays the rest only once', async () => {
    vi.useFakeTimers();
    const vaults: RecentVault[] = ['a', 'b', 'c'].map((name, index) => ({
      path: `/v/${name}`,
      name,
      openedAt: index,
    }));
    const stat: StatFolder = (folder) =>
      folder === '/v/b'
        ? new Promise(() => undefined)
        : folder === '/v/c'
          ? failing('ENOENT')(folder)
          : Promise.resolve(directory);

    const result = withFolderState(vaults, { stat, timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);

    await expect(result).resolves.toEqual([
      { path: '/v/a', name: 'a', openedAt: 0, exists: true },
      { path: '/v/b', name: 'b', openedAt: 1, exists: true },
      { path: '/v/c', name: 'c', openedAt: 2, exists: false },
    ]);
    vi.useRealTimers();
  });

  it('leaves the stored entries as they are', async () => {
    const stored: RecentVault = { path: '/v/a', name: 'a', openedAt: 1 };
    await withFolderState([stored], { stat: async () => directory });
    expect(stored).toEqual({ path: '/v/a', name: 'a', openedAt: 1 });
  });
});
