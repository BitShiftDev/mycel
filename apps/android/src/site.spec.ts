import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HostProcess } from '../test/host-process';

const pack = (...args: string[]) => args.map((arg) => `${arg.length}:${arg}`).join('');
const { token } = HostProcess;

let folder: string;
let host: HostProcess;
/** Unter `127.0.0.1` antwortet die Oberfläche, unter `localhost` der Vault. */
let app: string;
let vault: string;

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'mycel-site-'));
  await mkdir(path.join(folder, 'site'));
  await writeFile(path.join(folder, 'site/index.html'), '<script data-token="%MYCEL_TOKEN%">');
  await mkdir(path.join(folder, 'vault/Übung + Lösung'), { recursive: true });
  await writeFile(path.join(folder, 'vault/Übung + Lösung/a.txt'), '0123456789');
  await writeFile(path.join(folder, 'vault/seite.html'), '<script>1</script>');
  await writeFile(path.join(folder, 'geheim.txt'), 'geheim');
  await symlink(path.join(folder, 'geheim.txt'), path.join(folder, 'vault/link.txt'));
  host = await HostProcess.start({ profile: folder, site: path.join(folder, 'site') });
  app = `http://127.0.0.1:${host.port}`;
  vault = `http://localhost:${host.port}`;
  const answered = new Promise<void>((resolve) => (host.onMessage = () => resolve()));
  host.call(token, 1, 'vault', pack('kennung', path.join(folder, 'vault')));
  await answered;
});

afterAll(async () => {
  host.stop();
  await rm(folder, { recursive: true, force: true });
});

const file = `/kennung/${encodeURIComponent('Übung + Lösung')}/a.txt`;
const get = (range?: string) => fetch(vault + file, { headers: range ? { Range: range } : {} });

describe('Site', () => {
  it('liefert Dateien des Vaults, ganz und in Ausschnitten', async () => {
    const whole = await get();
    expect([whole.status, await whole.text()]).toEqual([200, '0123456789']);
    expect(whole.headers.get('access-control-allow-origin')).toBe('*');
    for (const [range, text, position] of [
      ['bytes=2-4', '234', 'bytes 2-4/10'],
      ['bytes=7-', '789', 'bytes 7-9/10'],
      ['bytes=-3', '789', 'bytes 7-9/10'],
      ['bytes=8-99', '89', 'bytes 8-9/10'],
    ]) {
      const part = await get(range);
      expect([part.status, await part.text()]).toEqual([206, text]);
      expect(part.headers.get('content-range')).toBe(position);
    }
    expect((await get('bytes=10-')).status).toBe(416);
    expect((await get('bytes=4-2')).status).toBe(200);
  });

  it('sperrt HTML aus dem Vault ein', async () => {
    const page = await fetch(`${vault}/kennung/seite.html`);
    expect(page.headers.get('content-security-policy')).toBe('sandbox');
  });

  it('gibt nichts außerhalb des Vaults heraus', async () => {
    const statusOf = async (url: string) => (await fetch(url)).status;
    expect(await statusOf(`${vault}/kennung/link.txt`)).toBe(403);
    expect(await statusOf(`${vault}/kennung/..%2Fgeheim.txt`)).toBe(400);
    expect(await statusOf(`${vault}/andere/seite.html`)).toBe(404);
    expect(await statusOf(`${app}/file/falsch${folder}/geheim.txt`)).toBe(403);
    expect(await statusOf(`${app}/file/${token}${folder}/geheim.txt`)).toBe(200);
  });

  it('nennt den Schlüssel nur der Seite selbst', async () => {
    const page = async (target: string) =>
      (await fetch(app, { headers: { 'Sec-Fetch-Dest': target } })).text();
    expect(await page('document')).toContain(token);
    expect(await page('iframe')).toBe('<script data-token="">');
  });

  it('antwortet ohne den richtigen Schlüssel gar nicht', async () => {
    const answers: string[] = [];
    host.onMessage = (json) => answers.push(json);
    host.call('falsch', 2, 'read', pack(path.join(folder, 'geheim.txt')));
    host.call(token, 3, 'read', pack(path.join(folder, 'geheim.txt')));
    await expect.poll(() => answers).toHaveLength(1);
    expect(JSON.parse(answers[0]!)).toEqual([3, true, Buffer.from('geheim').toString('base64')]);
  });
});
