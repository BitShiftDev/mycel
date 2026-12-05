import { resourceBaseUrl, resourceUrl } from '@mycel/core';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FsVaultAdapter } from '../vault/fs-vault-adapter';
import { createResourceHandler, parseRange } from './resource-protocol';

const base = resourceBaseUrl('offen');

let folder: string;
let root: string;
let handle: (request: Request) => Promise<Response>;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'mycel-resource-'));
  root = path.join(folder, 'vault');
  await mkdir(path.join(root, 'Anhänge'), { recursive: true });
  await mkdir(path.join(root, '.obsidian'));
  await mkdir(path.join(folder, 'draussen'));
  await writeFile(path.join(root, 'Anhänge/Bild #1.png'), '0123456789');
  await writeFile(path.join(root, '.obsidian/logo.svg'), '<svg/>');
  await writeFile(path.join(root, 'leer.mp3'), '');
  await writeFile(path.join(folder, 'draussen/geheim.txt'), 'geheim');
  const adapter = new FsVaultAdapter(root, { trash: async () => {} });
  handle = createResourceHandler((id) => (id === 'offen' ? adapter : null));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const get = (file: string, headers: Record<string, string> = {}, method = 'GET') =>
  handle(new Request(resourceUrl(base, file, 123), { headers, method }));

describe('createResourceHandler', () => {
  it('delivers a file with type and length', async () => {
    const response = await get('Anhänge/Bild #1.png');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('Content-Length')).toBe('10');
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Content-Security-Policy')).toBeNull();
    expect(await response.text()).toBe('0123456789');
  });

  it('serves hidden files and keeps documents from running scripts', async () => {
    const response = await get('.obsidian/logo.svg');
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml');
    expect(response.headers.get('Content-Security-Policy')).toBe('sandbox');
    expect(await response.text()).toBe('<svg/>');
  });

  it.each([
    ['bytes=2-5', '2345', 'bytes 2-5/10'],
    ['bytes=7-', '789', 'bytes 7-9/10'],
    ['bytes=-3', '789', 'bytes 7-9/10'],
    ['bytes=8-100', '89', 'bytes 8-9/10'],
  ])('answers the range %s', async (range, body, contentRange) => {
    const response = await get('Anhänge/Bild #1.png', { Range: range });
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Range')).toBe(contentRange);
    expect(response.headers.get('Content-Length')).toBe(String(body.length));
    expect(await response.text()).toBe(body);
  });

  it('refuses a range behind the end of the file', async () => {
    const response = await get('Anhänge/Bild #1.png', { Range: 'bytes=10-' });
    expect(response.status).toBe(416);
    expect(response.headers.get('Content-Range')).toBe('bytes */10');
  });

  it('streams large files in pieces, also across a range', async () => {
    const data = Buffer.from(Array.from({ length: 700_000 }, (_, index) => index % 251));
    await writeFile(path.join(root, 'Film.mp4'), data);

    const whole = await get('Film.mp4');
    expect(Buffer.from(await whole.arrayBuffer()).equals(data)).toBe(true);

    const part = await get('Film.mp4', { Range: 'bytes=200000-600000' });
    expect(Buffer.from(await part.arrayBuffer()).equals(data.subarray(200_000, 600_001))).toBe(
      true,
    );
  });

  it('survives a reader that gives up, as media elements do when seeking', async () => {
    await writeFile(path.join(root, 'Film.mp4'), Buffer.alloc(700_000, 1));
    const reader = (await get('Film.mp4')).body!.getReader();
    expect((await reader.read()).value?.length).toBeGreaterThan(0);
    await expect(reader.cancel()).resolves.toBeUndefined();

    const unread = (await get('Film.mp4')).body!;
    await expect(unread.cancel()).resolves.toBeUndefined();
  });

  it('reports a file that shrinks while it is read', async () => {
    await writeFile(path.join(root, 'Film.mp4'), Buffer.alloc(700_000, 1));
    const response = await get('Film.mp4');
    await writeFile(path.join(root, 'Film.mp4'), 'kurz');
    await expect(response.arrayBuffer()).rejects.toThrow(/kürzer/);
  });

  it('answers HEAD and empty files without a body', async () => {
    const head = await get('Anhänge/Bild #1.png', {}, 'HEAD');
    expect(head.headers.get('Content-Length')).toBe('10');
    expect(head.body).toBeNull();

    const empty = await get('leer.mp3');
    expect(empty.status).toBe(200);
    expect(await empty.text()).toBe('');
    expect((await get('leer.mp3', { Range: 'bytes=0-' })).status).toBe(416);
  });

  it('only reads', async () => {
    expect((await get('leer.mp3', {}, 'POST')).status).toBe(405);
    expect((await get('leer.mp3', {}, 'DELETE')).status).toBe(405);
    const preflight = await get('leer.mp3', {}, 'OPTIONS');
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toBe('Range');
  });

  it('knows only open vaults, existing files and valid addresses', async () => {
    const closed = resourceUrl(resourceBaseUrl('zu'), 'Anhänge/Bild #1.png');
    expect((await handle(new Request(closed))).status).toBe(404);
    expect((await get('Fehlt.png')).status).toBe(404);
    expect((await get('leer.mp3/darunter')).status).toBe(404);
    expect((await get('Anhänge')).status).toBe(404);
    expect((await get('/')).status).toBe(404);
  });

  it('cannot be talked out of the vault with dots or encoded separators', async () => {
    const attempt = async (suffix: string) => (await handle(new Request(base + suffix))).status;
    expect(await attempt('../draussen/geheim.txt')).toBe(404);
    expect(await attempt('%2e%2e/draussen/geheim.txt')).toBe(404);
    expect(await attempt('..%2Fdraussen%2Fgeheim.txt')).toBe(400);
    expect(await attempt('..%5Cdraussen%5Cgeheim.txt')).toBe(400);
  });

  it('rejects symbolic links that lead out of the vault', async () => {
    await symlink(path.join(folder, 'draussen/geheim.txt'), path.join(root, 'Datei.txt'));
    await symlink(path.join(folder, 'draussen'), path.join(root, 'Ordner'));
    // Der Nachbar mit gleichem Namensanfang liegt auch draußen.
    await mkdir(path.join(folder, 'vault-alt'));
    await writeFile(path.join(folder, 'vault-alt/geheim.txt'), 'geheim');
    await symlink(path.join(folder, 'vault-alt'), path.join(root, 'Alt'));

    for (const file of ['Datei.txt', 'Ordner/geheim.txt', 'Alt/geheim.txt']) {
      const response = await get(file);
      expect(response.status).toBe(403);
      expect(await response.text()).toContain('führt aus dem Vault heraus');
    }
  });

  it('follows links inside the vault and a vault that is itself a link', async () => {
    await symlink(path.join(root, 'Anhänge'), path.join(root, 'Kurz'));
    expect(await (await get('Kurz/Bild #1.png')).text()).toBe('0123456789');

    const linked = path.join(folder, 'verknüpft');
    await symlink(root, linked);
    const adapter = new FsVaultAdapter(linked, { trash: async () => {} });
    const response = await createResourceHandler(() => adapter)(
      new Request(resourceUrl(base, 'Anhänge/Bild #1.png')),
    );
    expect(await response.text()).toBe('0123456789');
  });
});

describe('parseRange', () => {
  it.each([null, 'bytes=-', 'bytes=5-2', 'bytes=0-1,4-5', 'seiten=1-2', 'bytes=a-b'])(
    'ignores %s and delivers everything',
    (header) => {
      expect(parseRange(header, 10)).toBeNull();
    },
  );

  it('limits a suffix to the file size and rejects an empty one', () => {
    expect(parseRange('bytes=-100', 10)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=-0', 10)).toBe('unsatisfiable');
    expect(parseRange('bytes=-1', 0)).toBe('unsatisfiable');
  });
});
