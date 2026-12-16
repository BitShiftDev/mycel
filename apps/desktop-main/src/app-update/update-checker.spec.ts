import { PROJECT_RELEASES_API, UPDATE_CHANNELS, UPDATE_CHECK_INTERVAL_MS } from '@mycel/core';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdateChecker, type UpdateFetch } from './update-checker';
import { registerUpdateIpc } from './update-ipc';

const page = (tag: string) => `https://github.com/BitShiftDev/mycel/releases/tag/${tag}`;

function releases(...tags: string[]): Response {
  return new Response(
    JSON.stringify(
      tags.map((tag) => ({
        tag_name: tag,
        html_url: page(tag),
        prerelease: tag.includes('-'),
        draft: false,
      })),
    ),
  );
}

let dir: string;
let file: string;
let now: number;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mycel-update-'));
  file = path.join(dir, 'update-check.json');
  now = 100 * UPDATE_CHECK_INTERVAL_MS;
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function checker(fetch: UpdateFetch, overrides: { current?: string; enabled?: boolean } = {}) {
  return new UpdateChecker({
    filePath: file,
    fetch,
    currentVersion: overrides.current ?? '0.1.0-beta.1',
    enabledByDefault: overrides.enabled ?? true,
    now: () => now,
  });
}

describe('UpdateChecker', () => {
  it('fragt die Release-Liste des Projekts ab und merkt sich die neue Version', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => releases('v0.1.0-beta.2', 'v0.1.0-beta.1'));
    const state = await checker(fetch).check(false);
    expect(fetch).toHaveBeenCalledWith(
      PROJECT_RELEASES_API,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(state).toMatchObject({
      current: '0.1.0-beta.1',
      enabled: true,
      lastCheck: now,
      available: { version: '0.1.0-beta.2', url: page('v0.1.0-beta.2') },
      notified: null,
      error: null,
    });
    const stored = JSON.parse(await readFile(file, 'utf8'));
    expect(stored.available.version).toBe('0.1.0-beta.2');
    expect(stored).not.toHaveProperty('enabled');
  });

  it('fragt höchstens einmal am Tag, auch nach einem Neustart', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => releases('v0.1.0-beta.1'));
    await checker(fetch).check(false);
    now += UPDATE_CHECK_INTERVAL_MS - 1;
    const again = await checker(fetch).check(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(again.available).toBeNull();
    now += 1;
    await checker(fetch).check(false);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('teilt gleichzeitige Abfragen', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => releases('v0.1.0-beta.2'));
    const instance = checker(fetch);
    await Promise.all([instance.check(false), instance.check(true)]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('fragt ausgeschaltet nur auf Wunsch', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => releases('v0.1.0-beta.2'));
    const instance = checker(fetch, { enabled: false });
    expect((await instance.check(false)).enabled).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect((await instance.check(true)).available?.version).toBe('0.1.0-beta.2');
  });

  it('merkt sich den Schalter über die Voreinstellung hinweg', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => releases());
    await checker(fetch).setEnabled(false);
    const state = await checker(fetch, { enabled: true }).check(false);
    expect(state.enabled).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    await checker(fetch, { enabled: false }).setEnabled(true);
    expect((await checker(fetch, { enabled: false }).status()).enabled).toBe(true);
  });

  it('weist auf jede Version einmal hin', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => releases('v0.1.0-beta.2'));
    await checker(fetch).check(false);
    const state = await checker(fetch).markNotified('0.1.0-beta.2');
    expect(state.notified).toBe('0.1.0-beta.2');
    expect((await checker(fetch).status()).notified).toBe('0.1.0-beta.2');
  });

  it('vergisst eine gemerkte Version, sobald sie nicht mehr neuer ist', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => releases('v0.1.0-beta.2'));
    await checker(fetch).check(false);
    expect((await checker(fetch, { current: '0.1.0-beta.2' }).status()).available).toBeNull();
  });

  it('zählt einen Versuch ohne Netz nicht als Abfrage', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => {
      throw new TypeError('net::ERR_INTERNET_DISCONNECTED');
    });
    const state = await checker(fetch).check(false);
    expect(state.error).toEqual({ code: 'network', message: 'net::ERR_INTERNET_DISCONNECTED' });
    expect(state.lastCheck).toBeNull();
    await checker(fetch).check(false);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('meldet die Grenze der API und zählt sie als Abfrage', async () => {
    const fetch = vi.fn<UpdateFetch>(
      async () =>
        new Response('{}', {
          status: 403,
          headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1700000000' },
        }),
    );
    const state = await checker(fetch).check(false);
    expect(state.error).toEqual({ code: 'rate-limited', resetAt: 1_700_000_000_000 });
    expect(state.lastCheck).toBe(now);
  });

  it('behält die gemerkte Version, wenn eine Abfrage scheitert', async () => {
    const ok = vi.fn<UpdateFetch>(async () => releases('v0.1.0-beta.2'));
    await checker(ok).check(false);
    const failing = vi.fn<UpdateFetch>(async () => new Response('', { status: 500 }));
    const state = await checker(failing).check(true);
    expect(state.error).toEqual({ code: 'http', status: 500 });
    expect(state.available?.version).toBe('0.1.0-beta.2');
  });

  it('verwirft Antworten, die nicht von GitHub kommen', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => {
      const response = releases('v9.0.0');
      Object.defineProperty(response, 'url', { value: 'https://example.com/releases' });
      return response;
    });
    const state = await checker(fetch).check(false);
    expect(state.error?.code).toBe('unexpected');
    expect(state.available).toBeNull();
  });

  it('nimmt eine unlesbare Datei als leer', async () => {
    await writeFile(file, '{ kaputt');
    const state = await checker(vi.fn<UpdateFetch>()).status();
    expect(state).toMatchObject({ lastCheck: null, available: null, enabled: true });
  });
});

describe('registerUpdateIpc', () => {
  it('beantwortet die Kanäle und prüft die Argumente', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const fetch = vi.fn<UpdateFetch>(async () => releases('v0.1.0-beta.2'));
    registerUpdateIpc({
      ipcMain: { handle: (channel, listener) => handlers.set(channel, listener) },
      checker: checker(fetch, { enabled: false }),
    });
    // `ipcMain.handle` macht aus einer Ausnahme eine abgelehnte Antwort.
    const call = async (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);
    await expect(call(UPDATE_CHANNELS.check, { force: false })).resolves.toMatchObject({
      available: null,
    });
    await expect(call(UPDATE_CHANNELS.check, { force: true })).resolves.toMatchObject({
      available: { version: '0.1.0-beta.2' },
    });
    await expect(call(UPDATE_CHANNELS.setEnabled, 'ja')).rejects.toThrow();
    await expect(call(UPDATE_CHANNELS.setEnabled, true)).resolves.toMatchObject({ enabled: true });
    await expect(call(UPDATE_CHANNELS.markNotified, '<script>')).rejects.toThrow();
    await expect(call(UPDATE_CHANNELS.markNotified, '0.1.0-beta.2')).resolves.toMatchObject({
      notified: '0.1.0-beta.2',
    });
    await expect(call(UPDATE_CHANNELS.status)).resolves.toMatchObject({ enabled: true });
  });
});
