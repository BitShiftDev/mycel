import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from './fixtures';

/**
 * Bauplan 6.2, Stufe 1: `requestUrl` der Plugins geht über den Main-Prozess und kennt deshalb
 * keine CORS-Beschränkung. Der Server antwortet ohne CORS-Kopfzeilen; `fetch` im Renderer würde
 * daran scheitern.
 */
test('HTTP-Anfragen laufen über den Main-Prozess', async ({ window }) => {
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      response.writeHead(201, { 'Content-Type': 'application/json', 'X-Antwort': 'ja' });
      response.end(JSON.stringify({ method: request.method, body }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  try {
    const result = await window.evaluate(async (target) => {
      const { ipcRenderer } = (
        globalThis as unknown as {
          require: (id: string) => {
            ipcRenderer: { invoke(...args: unknown[]): Promise<unknown> };
          };
        }
      ).require('electron');
      const response = (await ipcRenderer.invoke('mycel:http:request', {
        url: target,
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: 'Hallo',
      })) as { status: number; headers: Record<string, string>; body: Uint8Array };
      const refused = await ipcRenderer
        .invoke('mycel:http:request', { url: 'file:///etc/hostname', method: 'GET' })
        .then(
          () => 'angenommen',
          (error: Error) => error.message,
        );
      return {
        status: response.status,
        header: response.headers['x-antwort'],
        text: new TextDecoder().decode(response.body),
        refused,
      };
    }, url);

    expect(result.status).toBe(201);
    expect(result.header).toBe('ja');
    expect(JSON.parse(result.text)).toEqual({ method: 'POST', body: 'Hallo' });
    expect(result.refused).toContain('Nur http: und https:');
  } finally {
    server.close();
  }
});
