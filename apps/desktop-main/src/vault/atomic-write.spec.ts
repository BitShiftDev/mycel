import {
  chmod,
  link,
  lstat,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isTemporaryName, writeAtomic } from './atomic-write';
import { CreationTimes } from './creation-times';
import { FsVaultAdapter } from './fs-vault-adapter';
import { toVaultChanges } from './vault-watcher';

const isRoot = process.getuid?.() === 0;
const isWindows = process.platform === 'win32';

let root: string;
let file: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mycel-atomic-'));
  file = path.join(root, 'Notiz.md');
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const failure = (code: string) => Object.assign(new Error(code), { code });

describe('writeAtomic', () => {
  it('tauscht die Datei aus und lässt keine Zwischendatei zurück', async () => {
    await writeFile(file, 'alt');
    const seen: string[] = [];
    await writeAtomic(file, 'neu', {
      rename: async (from, to) => {
        // Bis zum Austausch steht die alte Fassung da, die neue liegt schon vollständig bereit.
        seen.push(await readFile(to, 'utf8'), await readFile(from, 'utf8'));
        expect(isTemporaryName(path.basename(from))).toBe(true);
        const { rename } = await import('node:fs/promises');
        await rename(from, to);
      },
    });
    expect(seen).toEqual(['alt', 'neu']);
    expect(await readFile(file, 'utf8')).toBe('neu');
    expect(await readdir(root)).toEqual(['Notiz.md']);
  });

  it('lässt die alte Fassung stehen, wenn etwa der Datenträger voll ist', async () => {
    await writeFile(file, 'alt');
    const full = async () => Promise.reject(failure('ENOSPC'));
    await expect(writeAtomic(file, 'neu', { rename: full })).rejects.toThrow('ENOSPC');
    expect(await readFile(file, 'utf8')).toBe('alt');
    expect(await readdir(root)).toEqual(['Notiz.md']);
  });

  it('versucht es bei einer gesperrten Datei erneut und schreibt sonst direkt', async () => {
    await writeFile(file, 'alt');
    const locked = vi.fn(async () => Promise.reject(failure('EPERM')));
    expect(await writeAtomic(file, 'neu', { rename: locked })).toBeNull();
    expect(locked.mock.calls.length).toBeGreaterThan(1);
    expect(await readFile(file, 'utf8')).toBe('neu');
    expect(await readdir(root)).toEqual(['Notiz.md']);
  });

  it.skipIf(isWindows)('behält Links und Dateirechte', async () => {
    await writeFile(file, 'alt');
    await chmod(file, 0o640);
    await symlink(file, path.join(root, 'Link.md'));
    await writeAtomic(path.join(root, 'Link.md'), 'neu');
    expect((await lstat(path.join(root, 'Link.md'))).isSymbolicLink()).toBe(true);
    expect(await readFile(file, 'utf8')).toBe('neu');
    expect((await stat(file)).mode & 0o777).toBe(0o640);

    await link(file, path.join(root, 'Hart.md'));
    await writeAtomic(file, 'beide');
    expect(await readFile(path.join(root, 'Hart.md'), 'utf8')).toBe('beide');

    await symlink(path.join(root, 'Ziel.md'), path.join(root, 'Leer.md'));
    await writeAtomic(path.join(root, 'Leer.md'), 'da');
    expect(await readFile(path.join(root, 'Ziel.md'), 'utf8')).toBe('da');
  });

  it.skipIf(isWindows || isRoot)('achtet den Schreibschutz einer Datei', async () => {
    await writeFile(file, 'alt');
    await chmod(file, 0o444);
    await expect(writeAtomic(file, 'neu')).rejects.toThrow('EACCES');
    expect(await readFile(file, 'utf8')).toBe('alt');
  });
});

describe('Zwischendateien', () => {
  const temporary = '.mycel-123e4567-e89b-42d3-a456-426614174000.tmp';

  it('erscheinen weder in der Ordnerliste noch als Änderung', async () => {
    await writeFile(path.join(root, temporary), 'Rest nach einem Absturz');
    const vault = new FsVaultAdapter(root, { trash: async () => undefined });
    await vault.write('a.md', '');
    expect((await vault.list('/')).files).toEqual(['a.md']);
    expect(toVaultChanges(root, [{ type: 'create', path: path.join(root, temporary) }])).toEqual(
      [],
    );
    expect(isTemporaryName('.mycel-notizen.tmp')).toBe(false);
  });
});

describe('CreationTimes', () => {
  it('behält die Entstehungszeit über Speichern, Umbenennen und Neustart', async () => {
    const profile = path.join(root, 'profil', 'creation-times.json');
    const vaultRoot = path.join(root, 'vault');
    const open = (creationTimes: CreationTimes) =>
      new FsVaultAdapter(vaultRoot, { trash: async () => undefined, creationTimes });
    const times = new CreationTimes(profile);
    const vault = open(times);
    await vault.write('a.md', 'eins');
    const created = (await vault.stat('a.md'))!.ctime;

    for (const text of ['zwei', 'drei']) {
      await new Promise((resolve) => setTimeout(resolve, 15));
      await vault.write('a.md', text);
    }
    expect((await vault.stat('a.md'))!.ctime).toBe(created);
    await vault.rename('a.md', 'b.md');
    expect((await vault.stat('b.md'))!.ctime).toBe(created);

    await times.beforeExit();
    expect(times.beforeExit()).toBeNull();
    expect((await open(new CreationTimes(profile)).stat('b.md'))!.ctime).toBe(created);
  });
});
