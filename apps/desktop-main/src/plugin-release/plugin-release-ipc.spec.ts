import { PLUGIN_ASSET_LIMITS, PLUGIN_RELEASE_CHANNELS } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import {
  fetchPluginRelease,
  registerPluginReleaseIpc,
  type ReleaseFetch,
} from './plugin-release-ipc';

const REPO = { owner: 'owner', name: 'plugin' };
const API = 'https://api.github.com/repos/owner/plugin';
const DOWNLOAD = 'https://github.com/owner/plugin/releases/download/1.0.0';
const MANIFEST = JSON.stringify({ id: 'plugin', name: 'Plugin', version: '1.0.0' });

function release(assets: string[], page = 'https://github.com/owner/plugin/releases/tag/1.0.0') {
  return {
    tag_name: '1.0.0',
    html_url: page,
    assets: assets.map((name) => ({
      name,
      browser_download_url: `${page.replace(/\/tag\/.*$/, '/download/1.0.0')}/${name}`,
      size: 10,
    })),
  };
}

function json(value: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), { status, headers });
}

/** Antwortet je Adresse; was fehlt, ist ein Fehler im Test. */
function fakeFetch(
  routes: Record<string, () => Response>,
): ReleaseFetch & ReturnType<typeof vi.fn> {
  return vi.fn(async (url: string) => {
    const route = routes[url];
    if (!route) throw new Error(`unerwartete Anfrage: ${url}`);
    return route();
  });
}

describe('fetchPluginRelease', () => {
  it('downloads manifest, code and styles from the latest release', async () => {
    const fetch = fakeFetch({
      [`${API}/releases/latest`]: () => json(release(['manifest.json', 'main.js', 'styles.css'])),
      [`${DOWNLOAD}/manifest.json`]: () => new Response(`﻿${MANIFEST}`),
      [`${DOWNLOAD}/main.js`]: () => new Response('module.exports = {};'),
      [`${DOWNLOAD}/styles.css`]: () => new Response('.x {}'),
    });
    await expect(fetchPluginRelease(fetch, REPO, true)).resolves.toEqual({
      ok: true,
      release: {
        repo: 'owner/plugin',
        tag: '1.0.0',
        url: 'https://github.com/owner/plugin/releases/tag/1.0.0',
        manifest: MANIFEST,
        main: 'module.exports = {};',
        styles: '.x {}',
      },
    });
    expect(fetch).toHaveBeenCalledWith(
      `${API}/releases/latest`,
      expect.objectContaining({ headers: expect.objectContaining({ 'User-Agent': 'Mycel' }) }),
    );
  });

  it('loads only the manifest without code, and styles are optional', async () => {
    const fetch = fakeFetch({
      [`${API}/releases/latest`]: () => json(release(['manifest.json', 'main.js'])),
      [`${DOWNLOAD}/manifest.json`]: () => new Response(MANIFEST),
    });
    const result = await fetchPluginRelease(fetch, REPO, false);
    expect(result).toMatchObject({ ok: true, release: { main: null, styles: null } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('tells a missing repository from a repository without release', async () => {
    const missingRepo = fakeFetch({
      [`${API}/releases/latest`]: () => json({ message: 'Not Found' }, 404),
      [API]: () => json({ message: 'Not Found' }, 404),
    });
    await expect(fetchPluginRelease(missingRepo, REPO, true)).resolves.toEqual({
      ok: false,
      error: { code: 'repo-not-found', repo: 'owner/plugin' },
    });
    const noRelease = fakeFetch({
      [`${API}/releases/latest`]: () => json({ message: 'Not Found' }, 404),
      [API]: () => json({ full_name: 'owner/plugin' }),
    });
    await expect(fetchPluginRelease(noRelease, REPO, true)).resolves.toEqual({
      ok: false,
      error: { code: 'no-release', repo: 'owner/plugin' },
    });
  });

  it('names a missing main.js', async () => {
    const fetch = fakeFetch({
      [`${API}/releases/latest`]: () => json(release(['manifest.json'])),
      [`${DOWNLOAD}/manifest.json`]: () => new Response(MANIFEST),
    });
    await expect(fetchPluginRelease(fetch, REPO, true)).resolves.toEqual({
      ok: false,
      error: { code: 'asset-missing', repo: 'owner/plugin', tag: '1.0.0', asset: 'main.js' },
    });
  });

  it('reports the rate limit with the time it resets', async () => {
    const fetch = fakeFetch({
      [`${API}/releases/latest`]: () =>
        json({ message: 'API rate limit exceeded' }, 403, {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': '1800000000',
        }),
    });
    await expect(fetchPluginRelease(fetch, REPO, true)).resolves.toEqual({
      ok: false,
      error: { code: 'rate-limited', resetAt: 1_800_000_000_000 },
    });
  });

  it('turns a failed connection into a network error', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('net::ERR_INTERNET_DISCONNECTED');
    });
    await expect(fetchPluginRelease(fetch, REPO, true)).resolves.toEqual({
      ok: false,
      error: { code: 'network', message: 'net::ERR_INTERNET_DISCONNECTED' },
    });
  });

  it('refuses files that are too large, by declared size and while reading', async () => {
    const declared = fakeFetch({
      [`${API}/releases/latest`]: () =>
        ({
          ...json(release([])),
          json: async () => ({
            ...release([]),
            assets: [
              {
                name: 'manifest.json',
                browser_download_url: `${DOWNLOAD}/manifest.json`,
                size: PLUGIN_ASSET_LIMITS['manifest.json'] + 1,
              },
            ],
          }),
          ok: true,
          status: 200,
          headers: new Headers(),
          url: '',
        }) as Response,
    });
    await expect(fetchPluginRelease(declared, REPO, false)).resolves.toMatchObject({
      ok: false,
      error: { code: 'too-large', asset: 'manifest.json' },
    });

    const streamed = fakeFetch({
      [`${API}/releases/latest`]: () => json(release(['manifest.json'])),
      [`${DOWNLOAD}/manifest.json`]: () =>
        new Response('x'.repeat(PLUGIN_ASSET_LIMITS['manifest.json'] + 1)),
    });
    await expect(fetchPluginRelease(streamed, REPO, false)).resolves.toMatchObject({
      ok: false,
      error: { code: 'too-large', asset: 'manifest.json' },
    });
  });

  it('does not download assets that point outside the releases of the repository', async () => {
    const fetch = fakeFetch({
      [`${API}/releases/latest`]: () =>
        json({
          ...release([]),
          assets: [
            { name: 'manifest.json', browser_download_url: 'https://example.org/m.json', size: 1 },
          ],
        }),
    });
    await expect(fetchPluginRelease(fetch, REPO, false)).resolves.toMatchObject({
      ok: false,
      error: { code: 'unexpected' },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('discards answers that arrive from a host outside GitHub', async () => {
    const fetch = fakeFetch({
      [`${API}/releases/latest`]: () => {
        const response = json(release(['manifest.json']));
        Object.defineProperty(response, 'url', { value: 'https://example.org/latest' });
        return response;
      },
    });
    await expect(fetchPluginRelease(fetch, REPO, false)).resolves.toMatchObject({
      ok: false,
      error: { code: 'unexpected', message: expect.stringContaining('example.org') },
    });
  });

  it('follows a renamed repository to its new name', async () => {
    const page = 'https://github.com/new-owner/new-name/releases/tag/1.0.0';
    const fetch = fakeFetch({
      [`${API}/releases/latest`]: () => json(release(['manifest.json'], page)),
      'https://github.com/new-owner/new-name/releases/download/1.0.0/manifest.json': () =>
        new Response(MANIFEST),
    });
    await expect(fetchPluginRelease(fetch, REPO, false)).resolves.toMatchObject({
      ok: true,
      release: { repo: 'new-owner/new-name' },
    });
  });
});

describe('registerPluginReleaseIpc', () => {
  it('answers the channel and rejects requests that are not owner/repo', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const fetch = fakeFetch({
      [`${API}/releases/latest`]: () => json(release(['manifest.json'])),
      [`${DOWNLOAD}/manifest.json`]: () => new Response(MANIFEST),
    });
    registerPluginReleaseIpc({
      ipcMain: { handle: (channel, listener) => handlers.set(channel, listener) },
      fetch,
    });
    const handler = handlers.get(PLUGIN_RELEASE_CHANNELS.fetch)!;
    await expect(handler({}, { repo: 'owner/plugin', withCode: false })).resolves.toMatchObject({
      ok: true,
    });
    expect(() => handler({}, { repo: 'https://example.org/x/y', withCode: false })).toThrow();
  });
});
