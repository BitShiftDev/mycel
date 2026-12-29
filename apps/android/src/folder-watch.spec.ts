import type { VaultChange } from '@mycel/core';
import { mkdir, mkdtemp, rename, rm, unlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { watchFolder, type FolderSource, type FolderWatch } from './folder-watch';
import { native } from './native';

let root: string;
let changes: VaultChange[];
let watched: string[];
let watch: FolderWatch;

const source: FolderSource = {
  scan: (base, folder, recursive) =>
    native().call('scan', base, folder, recursive ? 'recursive' : 'one'),
  watch: async (folders) => void watched.push(...folders),
  clear: async () => void (watched = []),
};
const at = (name: string) => path.join(root, name);
const seen = () => changes.splice(0).map(({ type, path: file }) => `${type} ${file}`);

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mycel-watch-'));
  changes = [];
  watched = [];
  await mkdir(at('Fach/Übung'), { recursive: true });
  await mkdir(at('.git/objects'), { recursive: true });
  await writeFile(at('Fach/a.md'), 'a');
  await writeFile(at('b.md'), 'b');
  watch = await watchFolder(source, root, { onChanges: (list) => changes.push(...list) });
});

afterEach(async () => {
  await watch.close();
  await rm(root, { recursive: true, force: true });
});

describe('watchFolder', () => {
  it('beobachtet jeden Ordner außer versteckten', () => {
    expect(watched.sort()).toEqual([root, at('Fach'), at('Fach/Übung')].sort());
  });

  it('meldet neue, geänderte und gelöschte Dateien', async () => {
    await writeFile(at('neu.md'), 'x');
    await writeFile(at('b.md'), 'länger');
    await unlink(at('Fach/a.md'));
    await watch.changed([root, at('Fach')]);
    expect(seen().sort()).toEqual(['create neu.md', 'delete Fach/a.md', 'update b.md']);
  });

  it('bemerkt eine Änderung bei gleicher Größe an der Zeit', async () => {
    await writeFile(at('b.md'), 'c');
    await utimes(at('b.md'), new Date(), new Date(Date.now() + 5000));
    await watch.changed([root]);
    expect(seen()).toEqual(['update b.md']);
  });

  it('nimmt einen verschobenen Ordner samt Inhalt mit und beobachtet ihn', async () => {
    await rename(at('Fach'), at('Modul'));
    await watch.changed([root]);
    expect(seen().sort()).toEqual(
      [
        'create Modul',
        'create Modul/a.md',
        'create Modul/Übung',
        'delete Fach',
        'delete Fach/a.md',
        'delete Fach/Übung',
      ].sort(),
    );
    expect(watched).toContain(at('Modul/Übung'));
  });

  it('übergeht Meldungen aus gelöschten und fremden Ordnern', async () => {
    await rm(at('Fach'), { recursive: true });
    await watch.changed([at('Fach'), path.dirname(root), root]);
    expect(seen().sort()).toEqual(['delete Fach', 'delete Fach/a.md', 'delete Fach/Übung'].sort());
    await watch.changed([at('Fach')]);
    expect(seen()).toEqual([]);
  });

  it('holt nach, was im Hintergrund geschah', async () => {
    await writeFile(at('Fach/Übung/tief.md'), 'x');
    await watch.refresh();
    expect(seen()).toEqual(['create Fach/Übung/tief.md']);
    await watch.refresh();
    expect(seen()).toEqual([]);
  });
});
