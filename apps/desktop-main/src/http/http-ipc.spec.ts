import { HTTP_CHANNELS } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import { registerHttpIpc, type MainFetch } from './http-ipc';

function setup(fetch: MainFetch) {
  let handler: ((event: unknown, ...args: unknown[]) => unknown) | undefined;
  registerHttpIpc({
    ipcMain: {
      handle: (channel, listener) => {
        expect(channel).toBe(HTTP_CHANNELS.request);
        handler = listener;
      },
    },
    fetch,
  });
  return (request: unknown) => handler!({}, request) as Promise<unknown>;
}

describe('registerHttpIpc', () => {
  it('runs the request and returns status, lowercase headers and the body as bytes', async () => {
    const fetch = vi.fn<MainFetch>(
      async () => new Response('{"ok":true}', { status: 201, headers: { 'X-Antwort': 'ja' } }),
    );
    const call = setup(fetch);

    const response = (await call({
      url: 'https://example.org/api',
      method: 'post',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })) as { status: number; headers: Record<string, string>; body: Uint8Array };

    expect(fetch).toHaveBeenCalledWith('https://example.org/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(response.status).toBe(201);
    expect(response.headers['x-antwort']).toBe('ja');
    expect(new TextDecoder().decode(response.body)).toBe('{"ok":true}');
  });

  it('refuses anything but http and https', async () => {
    const fetch = vi.fn<MainFetch>();
    await expect(setup(fetch)({ url: 'file:///etc/passwd', method: 'GET' })).rejects.toThrow(
      'Nur http: und https:',
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
