import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { moveToTrash } from './trash';

let root: string;
beforeEach(async () => void (root = await mkdtemp(path.join(tmpdir(), 'mycel-trash-'))));
afterEach(() => rm(root, { recursive: true, force: true }));

it('verschiebt in den Papierkorb und ersetzt dort nichts', async () => {
  for (const text of ['eins', 'zwei', 'drei']) {
    await writeFile(path.join(root, 'Notiz.md'), text);
    await moveToTrash(root, path.join(root, 'Notiz.md'));
  }
  await mkdir(path.join(root, 'Ordner'));
  await writeFile(path.join(root, 'Ordner/a.md'), '');
  await moveToTrash(root, path.join(root, 'Ordner'));

  expect(await readdir(root)).toEqual(['.trash']);
  expect((await readdir(path.join(root, '.trash'))).sort()).toEqual(
    ['Notiz 2.md', 'Notiz 3.md', 'Notiz.md', 'Ordner'].sort(),
  );
  expect(await readFile(path.join(root, '.trash/Notiz 3.md'), 'utf8')).toBe('drei');
});
