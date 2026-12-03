import { describe, expect, it } from 'vitest';
import { parseHttpRequest } from './http-ipc';

describe('parseHttpRequest', () => {
  it('accepts http and https requests with text headers and text or byte bodies', () => {
    expect(
      parseHttpRequest({
        url: 'https://example.org/api',
        method: 'post',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
    ).toEqual({
      url: 'https://example.org/api',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const bytes = new Uint8Array([1, 2]);
    expect(parseHttpRequest({ url: 'http://localhost', method: 'PUT', body: bytes }).body).toBe(
      bytes,
    );
  });

  it.each([
    [{ url: 'file:///etc/passwd', method: 'GET' }, 'Nur http: und https:'],
    [{ url: 'kein url', method: 'GET' }, 'Ungültige URL'],
    [{ url: 'https://x', method: 'GET\r\n' }, 'Ungültige Methode'],
    [{ url: 'https://x', method: 'GET', headers: { a: 1 } }, 'kein Text'],
    [{ url: 'https://x', method: 'GET', body: {} }, 'Text oder Bytes'],
  ])('rejects %j', (request, message) => {
    expect(() => parseHttpRequest(request)).toThrow(message);
  });
});
