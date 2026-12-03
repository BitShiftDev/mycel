import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  request,
  requestUrl,
  RequestUrlError,
  setHttpTransport,
  type HttpTransport,
} from './request-url';

const encode = (text: string) => new TextEncoder().encode(text);

afterEach(() => setHttpTransport(null));

describe('requestUrl', () => {
  it('sends through the transport and offers the body as bytes, text and JSON', async () => {
    const transport = vi.fn<HttpTransport>(async () => ({
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: encode('{"ok":true}'),
    }));
    setHttpTransport(transport);

    const response = requestUrl({
      url: 'https://example.org/api',
      method: 'POST',
      contentType: 'application/json',
      body: '{}',
    });
    expect(await response.json).toEqual({ ok: true });
    expect(await response.text).toBe('{"ok":true}');
    expect(new Uint8Array(await response.arrayBuffer)).toEqual(encode('{"ok":true}'));
    expect((await response).status).toBe(200);
    expect(transport).toHaveBeenCalledWith({
      url: 'https://example.org/api',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
  });

  it('throws for 400 and above unless throw is false', async () => {
    setHttpTransport(async () => ({ status: 404, headers: {}, body: encode('fehlt') }));
    await expect(requestUrl('https://example.org/x')).rejects.toMatchObject({
      name: 'RequestUrlError',
      status: 404,
    });
    await expect(requestUrl('https://example.org/x')).rejects.toBeInstanceOf(RequestUrlError);
    const response = await requestUrl({ url: 'https://example.org/x', throw: false });
    expect(response.status).toBe(404);
    expect(response.text).toBe('fehlt');
  });

  it('sends binary bodies as bytes and request returns only the text', async () => {
    const transport = vi.fn<HttpTransport>(async () => ({
      status: 200,
      headers: {},
      body: encode('antwort'),
    }));
    setHttpTransport(transport);
    expect(await request({ url: 'https://example.org', body: new Uint8Array([1, 2]).buffer })).toBe(
      'antwort',
    );
    expect(transport.mock.calls[0]?.[0].body).toEqual(new Uint8Array([1, 2]));
  });
});
