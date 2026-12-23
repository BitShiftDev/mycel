import { link, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Vault } from '@mycel/core';
import { FsVaultAdapter, isCaseOnlyRename } from './fs-vault-adapter';

let root: string;
let trash: ReturnType<typeof vi.fn<(absolutePath: string) => Promise<void>>>;
let vault: FsVaultAdapter;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mycel-vault-'));
  trash = vi.fn(async (absolutePath: string) => rm(absolutePath, { recursive: true }));
  vault = new FsVaultAdapter(root, { trash });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('FsVaultAdapter', () => {
  it('writes text into new folders and reads it back', async () => {
    await vault.write('Projekte/Mycel/Notiz.md', '# Hallo');
    await expect(vault.read('/Projekte//Mycel/Notiz.md')).resolves.toBe('# Hallo');
    await expect(readFile(path.join(root, 'Projekte/Mycel/Notiz.md'), 'utf8')).resolves.toBe(
      '# Hallo',
    );
  });

  it('round-trips binary data', async () => {
    const bytes = new Uint8Array([0, 1, 2, 250]);
    await vault.writeBinary('Bilder/a.png', bytes.buffer);
    expect(new Uint8Array(await vault.readBinary('Bilder/a.png'))).toEqual(bytes);
  });

  it('reports files, folders and missing entries in stat', async () => {
    await vault.write('a/b.md', 'äö');
    await expect(vault.stat('a/b.md')).resolves.toMatchObject({ type: 'file', size: 4 });
    await expect(vault.stat('a')).resolves.toMatchObject({ type: 'folder', size: 0 });
    await expect(vault.stat('/')).resolves.toMatchObject({ type: 'folder' });
    await expect(vault.stat('fehlt.md')).resolves.toBeNull();
    await expect(vault.stat('a/b.md/c')).resolves.toBeNull();
  });

  it('lists direct children with vault-relative paths', async () => {
    await vault.write('b.md', '');
    await vault.write('a.md', '');
    await vault.write('Ordner/c.md', '');
    await vault.mkdir('Leer');

    await expect(vault.list('/')).resolves.toEqual({
      files: ['a.md', 'b.md'],
      folders: ['Leer', 'Ordner'],
    });
    await expect(vault.list('Ordner')).resolves.toEqual({ files: ['Ordner/c.md'], folders: [] });
  });

  it('follows symbolic links and skips dangling ones', async () => {
    await vault.write('Ziel/x.md', '');
    await symlink(path.join(root, 'Ziel'), path.join(root, 'Link'));
    await symlink(path.join(root, 'weg.md'), path.join(root, 'tot.md'));
    await expect(vault.list('/')).resolves.toEqual({ files: [], folders: ['Link', 'Ziel'] });
  });

  it('liest alte Kodierungen und schreibt UTF-8, ohne Umlaute zu verlieren', async () => {
    const file = path.join(root, 'Alt.md');
    await writeFile(file, Buffer.from('Grüße aus Köln', 'latin1'));
    await vault.write('Alt.md', `${await vault.read('Alt.md')}!`);
    expect(await readFile(file, 'utf8')).toBe('Grüße aus Köln!');
  });

  it('zeigt die Startmarke nicht und lässt sie in der Datei', async () => {
    const file = path.join(root, 'Marke.md');
    await writeFile(file, '\uFEFF---\na: 1\n---\n');
    expect(await vault.read('Marke.md')).toBe('---\na: 1\n---\n');
    await vault.write('Marke.md', 'neu');
    expect(await readFile(file, 'utf8')).toBe('\uFEFFneu');
  });

  // macOS sieht beide Schreibweisen als denselben Namen.
  describe.skipIf(process.platform === 'darwin')('mit anders gespeicherten Namen', () => {
    const FOLDER = 'Übungen'.normalize('NFD');
    const NOTE = 'Lösung\u00a01.md'.normalize('NFD');

    it('öffnet Ordner und Dateien und behält ihre Namen auf der Festplatte', async () => {
      await mkdir(path.join(root, FOLDER));
      await writeFile(path.join(root, FOLDER, NOTE), 'a');
      const model = new Vault(vault);
      await model.load();
      const note = model.getFile('Übungen/Lösung 1.md')!;
      expect(await model.read(note)).toBe('a');
      await model.modify(note, 'b');
      await model.create('Übungen/Neu.md', '');
      expect((await readdir(path.join(root, FOLDER))).sort()).toEqual([NOTE, 'Neu.md'].sort());
      expect(await readFile(path.join(root, FOLDER, NOTE), 'utf8')).toBe('b');
      expect(vault.resolve(note.path)).toBe(path.join(root, FOLDER, NOTE));
    });

    it('benennt um und löscht', async () => {
      await mkdir(path.join(root, FOLDER));
      await writeFile(path.join(root, FOLDER, NOTE), 'a');
      const model = new Vault(vault);
      await model.load();
      await model.rename(model.getFolder('Übungen')!, 'Üben');
      expect(await readdir(root)).toEqual(['Üben']);
      expect(await model.read(model.getFile('Üben/Lösung 1.md')!)).toBe('a');
      await model.trash(model.getFile('Üben/Lösung 1.md')!);
      expect(await readdir(path.join(root, 'Üben'))).toEqual([]);
    });

    it('findet, was ein anderes Programm nach dem Laden anlegt oder umbenennt', async () => {
      const model = new Vault(vault);
      await model.load();
      await mkdir(path.join(root, FOLDER));
      await writeFile(path.join(root, FOLDER, NOTE), 'a');
      await model.applyChanges([{ type: 'create', path: 'Übungen/Lösung 1.md' }]);
      expect(await model.read(model.getFile('Übungen/Lösung 1.md')!)).toBe('a');
      await rm(path.join(root, FOLDER), { recursive: true });
      await vault.write('Übungen/Lösung 1.md', 'c');
      expect(await readdir(root)).toEqual(['Übungen']);
    });

    it('zeigt von zwei gleichen Namen den üblichen und übergeht Backslashes', async () => {
      await writeFile(path.join(root, 'Übung.md'), 'üblich');
      await writeFile(path.join(root, 'Übung.md'.normalize('NFD')), 'zerlegt');
      if (process.platform !== 'win32') await mkdir(path.join(root, 'a\\b'));
      expect(await vault.list('/')).toEqual({ files: ['Übung.md'], folders: [] });
      expect(await vault.read('Übung.md')).toBe('üblich');
    });
  });

  it('übergeht Links, die im Kreis führen', async () => {
    await vault.write('a/x.md', '');
    await vault.write('b/y.md', '');
    await symlink(path.join(root, 'selbst'), path.join(root, 'selbst'));
    await symlink(root, path.join(root, 'a/oben'));
    await symlink(path.join(root, 'b'), path.join(root, 'a/b'));
    await symlink(path.join(root, 'a'), path.join(root, 'b/a'));
    const model = new Vault(vault);
    await model.load();
    expect(await vault.stat('selbst')).toBeNull();
    expect(
      model
        .files()
        .map((file) => file.path)
        .sort(),
    ).toEqual(['a/b/y.md', 'a/x.md', 'b/a/x.md', 'b/y.md']);
  });

  it('renames files and folders and refuses to overwrite', async () => {
    await vault.write('a/x.md', 'x');
    await vault.write('b.md', 'b');

    await vault.rename('a', 'neu/a');
    await expect(vault.read('neu/a/x.md')).resolves.toBe('x');
    await expect(vault.rename('b.md', 'neu/a/x.md')).rejects.toThrow(/existiert bereits/);
    await expect(vault.rename('fehlt.md', 'c.md')).rejects.toThrow(/"fehlt.md" fehlt/);
  });

  it('refuses a case variant that is a different entry, e.g. a hard link on Linux', async () => {
    await vault.write('a.md', 'a');
    await link(path.join(root, 'a.md'), path.join(root, 'A.md'));
    await expect(vault.rename('a.md', 'A.md')).rejects.toThrow(/existiert bereits/);
  });

  it('moves entries to the system trash instead of deleting them', async () => {
    await vault.write('a/x.md', 'x');
    await vault.trash('a');
    expect(trash).toHaveBeenCalledWith(path.join(root, 'a'));
    await expect(vault.trash('a')).rejects.toThrow(/fehlt/);
    await expect(vault.trash('/')).rejects.toThrow(/fehlt/);
  });

  it('names the vault path when a file or folder is missing', async () => {
    await expect(vault.read('fehlt.md')).rejects.toThrow('Datei "fehlt.md" fehlt.');
    await expect(vault.list('fehlt')).rejects.toThrow('Ordner "fehlt" fehlt.');
  });

  it('rejects paths that leave the vault', async () => {
    await expect(vault.read('../draussen.md')).rejects.toThrow(/außerhalb des Vaults/);
    await expect(vault.write('a/../../x.md', '')).rejects.toThrow(/außerhalb des Vaults/);
    expect(() => vault.resolve('..')).toThrow(/außerhalb des Vaults/);
    expect(vault.resolve('..Notiz.md')).toBe(path.join(root, '..Notiz.md'));
  });

  it('converts absolute paths back to vault paths', () => {
    expect(vault.toVaultPath(path.join(root, 'a', 'b.md'))).toBe('a/b.md');
    expect(vault.toVaultPath(root)).toBe('/');
  });
});

describe('isCaseOnlyRename', () => {
  const same = { dev: 1, ino: 7 };

  it('accepts a new spelling that the file system folds onto the source itself', () => {
    // Windows und macOS: `stat('Notiz.md')` findet `notiz.md`, die Ordnerliste kennt nur den alten.
    expect(isCaseOnlyRename('notiz.md', 'Notiz.md', same, same, ['notiz.md'])).toBe(true);
    expect(isCaseOnlyRename('a/ordner', 'a/Ordner', same, same, ['ordner'])).toBe(true);
  });

  it('refuses real clashes and unrelated names', () => {
    expect(isCaseOnlyRename('notiz.md', 'Notiz.md', same, same, ['notiz.md', 'Notiz.md'])).toBe(
      false,
    );
    expect(isCaseOnlyRename('notiz.md', 'Notiz.md', same, { dev: 1, ino: 8 }, ['notiz.md'])).toBe(
      false,
    );
    expect(isCaseOnlyRename('notiz.md', 'andere.md', same, same, ['notiz.md'])).toBe(false);
    expect(isCaseOnlyRename('notiz.md', 'notiz.md', same, same, ['notiz.md'])).toBe(false);
  });

  it('relies on the folder listing where the file system reports no file id', () => {
    const unknown = { dev: 0, ino: 0 };
    expect(isCaseOnlyRename('x.md', 'X.md', unknown, unknown, ['x.md'])).toBe(true);
    expect(isCaseOnlyRename('x.md', 'X.md', unknown, unknown, ['x.md', 'X.md'])).toBe(false);
  });
});
