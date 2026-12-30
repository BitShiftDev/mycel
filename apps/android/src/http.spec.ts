import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nativeFetch } from './http';

let server: Server;
let other: Server;
let address: string;

beforeAll(async () => {
  other = createServer((request, response) =>
    response.end(JSON.stringify(request.headers.authorization ?? null)),
  );
  server = createServer((request, response) => {
    const { port } = other.address() as AddressInfo;
    switch (request.url) {
      case '/groß':
      case encodeURI('/groß'):
        return void response.end(Buffer.alloc(700_000, 7));
      case '/leer':
        return void response.writeHead(204).end();
      case '/fremd':
        return void response.writeHead(302, { Location: `http://localhost:${port}/` }).end();
      case '/hier':
        return void response.writeHead(303, { Location: '/spiegel' }).end();
      case '/langsam':
        return;
      default: {
        const parts: Buffer[] = [];
        request.on('data', (part: Buffer) => parts.push(part));
        request.on('end', () => {
          response.writeHead(request.url === '/fehler' ? 500 : 200, { 'X-Eigen': 'ja' });
          const body = Buffer.concat(parts).toString();
          response.end(
            JSON.stringify({ method: request.method, own: request.headers['x-a'], body }),
          );
        });
      }
    }
  });
  await Promise.all(
    [server, other].map((one) => new Promise<void>((done) => one.listen(0, '127.0.0.1', done))),
  );
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  for (const one of [server, other]) one.close();
  server.closeAllConnections();
});

describe('nativeFetch', () => {
  it('schickt Methode, Kopfzeilen und Inhalt', async () => {
    const response = await nativeFetch(`${address}/spiegel`, {
      method: 'POST',
      headers: { 'X-A': 'b' },
      body: 'Grüße',
    });
    expect(response.headers.get('x-eigen')).toBe('ja');
    expect(await response.json()).toEqual({ method: 'POST', own: 'b', body: 'Grüße' });
  });

  it('liefert Fehlerseiten, leere und große Antworten', async () => {
    const failed = await nativeFetch(`${address}/fehler`);
    expect([failed.status, (await failed.json()).method]).toEqual([500, 'GET']);
    expect((await nativeFetch(`${address}/leer`)).status).toBe(204);
    const large = new Uint8Array(
      await (await nativeFetch(encodeURI(`${address}/groß`))).arrayBuffer(),
    );
    expect([large.length, large[699_999]]).toEqual([700_000, 7]);
  });

  it('folgt Umleitungen, aber verrät die Anmeldung keinem fremden Server', async () => {
    const init = { method: 'POST', body: 'x', headers: { Authorization: 'geheim' } };
    const here = await nativeFetch(`${address}/hier`, init);
    expect(here.url).toBe(`${address}/spiegel`);
    expect(await here.json()).toMatchObject({ method: 'GET', body: '' });
    expect(await (await nativeFetch(`${address}/fremd`, init)).json()).toBeNull();
  });

  it('lehnt andere Adressen als Webseiten ab', async () => {
    await expect(nativeFetch('file:///etc/passwd')).rejects.toThrow('Keine Webadresse');
  });

  it('bricht ab', async () => {
    const abort = new AbortController();
    const answer = nativeFetch(`${address}/langsam`, { signal: abort.signal });
    setTimeout(() => abort.abort(new Error('genug')), 200);
    await expect(answer).rejects.toThrow('genug');
  });
});
