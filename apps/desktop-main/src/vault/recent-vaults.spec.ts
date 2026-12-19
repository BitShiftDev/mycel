import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RecentVaults } from './recent-vaults';

let dir: string;
let file: string;
let clock: number;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mycel-recent-'));
  file = path.join(dir, 'profil', 'vaults.json');
  clock = 1000;
});

afterEach(() => rm(dir, { recursive: true, force: true }));

const create = () => new RecentVaults(file, () => clock++);

describe('RecentVaults', () => {
  it('is empty without a file', async () => {
    expect(await create().list()).toEqual([]);
  });

  it('lists the newest vault first and persists across instances', async () => {
    const recent = create();
    await recent.add('/vaults/a', 'a');
    await recent.add('/vaults/b', 'b');

    expect((await create().list()).map((entry) => entry.path)).toEqual(['/vaults/b', '/vaults/a']);
  });

  it('moves a reopened vault to the front instead of duplicating it', async () => {
    const recent = create();
    await recent.add('/vaults/a', 'a');
    await recent.add('/vaults/b', 'b');
    await recent.add('/vaults/a', 'a');

    expect(await recent.list()).toEqual([
      { path: '/vaults/a', name: 'a', openedAt: 1002 },
      { path: '/vaults/b', name: 'b', openedAt: 1001 },
    ]);
  });

  it('keeps at most ten vaults', async () => {
    const recent = create();
    for (let i = 0; i < 12; i++) await recent.add(`/vaults/${i}`, String(i));

    const list = await recent.list();
    expect(list).toHaveLength(10);
    expect(list[0]?.path).toBe('/vaults/11');
  });

  it('forgets a vault', async () => {
    const recent = create();
    await recent.add('/vaults/a', 'a');
    await recent.add('/vaults/b', 'b');
    await recent.forget('/vaults/b');

    expect((await create().list()).map((entry) => entry.path)).toEqual(['/vaults/a']);
  });

  it('puts a restored vault back where its time says, so the start vault stays the same', async () => {
    const recent = create();
    await recent.add('/vaults/a', 'a');
    await recent.add('/vaults/b', 'b');
    await recent.add('/vaults/c', 'c');
    const [c, b] = await recent.list();
    await recent.forget('/vaults/b');

    await recent.restore(b!);

    expect((await create().list()).map((entry) => entry.path)).toEqual([
      c!.path,
      '/vaults/b',
      '/vaults/a',
    ]);
  });

  it('does not duplicate a restored vault that was opened again in the meantime', async () => {
    const recent = create();
    await recent.add('/vaults/a', 'a');
    const [old] = await recent.list();
    await recent.forget('/vaults/a');
    await recent.add('/vaults/a', 'a');

    await recent.restore(old!);

    const list = await create().list();
    expect(list).toHaveLength(1);
    expect(list[0]!.openedAt).toBeGreaterThan(old!.openedAt);
  });

  it('keeps the limit when it restores into a full list', async () => {
    const recent = create();
    await recent.add('/vaults/alt', 'alt');
    const [alt] = await recent.list();
    await recent.forget('/vaults/alt');
    for (let i = 0; i < 10; i++) await recent.add(`/vaults/${i}`, String(i));

    await recent.restore(alt!);

    const list = await create().list();
    expect(list).toHaveLength(10);
    expect(list.map((entry) => entry.path)).not.toContain('/vaults/alt');
  });

  it('treats an unreadable file as an empty list and rewrites it', async () => {
    const recent = create();
    await recent.add('/vaults/a', 'a');
    await writeFile(file, '{ kaputt');

    const fresh = create();
    expect(await fresh.list()).toEqual([]);
    await fresh.add('/vaults/b', 'b');
    expect(JSON.parse(await readFile(file, 'utf8')).vaults).toHaveLength(1);
  });

  it('skips malformed entries but keeps the valid ones', async () => {
    const recent = create();
    await recent.add('/vaults/a', 'a');
    const stored = JSON.parse(await readFile(file, 'utf8'));
    stored.vaults.push({ path: 5 }, null, 'x');
    await writeFile(file, JSON.stringify(stored));

    expect((await create().list()).map((entry) => entry.path)).toEqual(['/vaults/a']);
  });

  it('does not lose entries when two vaults are added at once', async () => {
    const recent = create();
    await Promise.all([recent.add('/vaults/a', 'a'), recent.add('/vaults/b', 'b')]);

    expect(await create().list()).toHaveLength(2);
  });
});
