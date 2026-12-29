import {
  PROJECT_RELEASES_API,
  UPDATE_CHANNELS,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_MANIFEST_NAME,
  UPDATE_SIGNATURE_NAME,
} from '@mycel/core';
import { generateKeyPairSync, sign } from 'node:crypto';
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

const trusted = generateKeyPairSync('ed25519');
const foreign = generateKeyPairSync('ed25519');

const KEYS = [
  {
    name: 'test',
    publicKey: trusted.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  },
];

function manifestOf(version: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schema: 1,
    app: 'app.mycel.desktop',
    version,
    channel: version.includes('-') ? 'beta' : 'stable',
    files: [
      {
        platform: 'linux',
        arch: 'x64',
        name: `Mycel-${version}-x86_64.AppImage`,
        size: 1000,
        sha512: 'a'.repeat(128),
      },
    ],
    ...extra,
  });
}

/** GitHub mit einem Release samt Update-Datei; `files` ersetzt, was unter einem Namen liegt. */
function signedRelease(
  version: string,
  options: {
    manifest?: string;
    key?: typeof trusted;
    files?: Record<string, string | null>;
  } = {},
) {
  const manifest = options.manifest ?? manifestOf(version);
  const signature = sign(null, Buffer.from(manifest), (options.key ?? trusted).privateKey);
  const files: Record<string, string | null> = {
    [UPDATE_MANIFEST_NAME]: manifest,
    [UPDATE_SIGNATURE_NAME]: `${signature.toString('base64')}\n`,
    ...options.files,
  };
  const base = `https://github.com/BitShiftDev/mycel/releases/download/v${version}`;
  return vi.fn<UpdateFetch>(async (url) => {
    if (url === PROJECT_RELEASES_API) {
      return new Response(
        JSON.stringify([
          {
            tag_name: `v${version}`,
            html_url: page(`v${version}`),
            prerelease: version.includes('-'),
            assets: Object.keys(files)
              .filter((name) => files[name] !== null)
              .map((name) => ({ name })),
          },
        ]),
      );
    }
    const body = files[url.slice(base.length + 1)];
    if (!url.startsWith(`${base}/`) || typeof body !== 'string') {
      throw new Error(`Unerwartete Anfrage: ${url}`);
    }
    return new Response(body);
  });
}

function checker(
  fetch: UpdateFetch,
  overrides: { current?: string; enabled?: boolean; platform?: string } = {},
) {
  return new UpdateChecker({
    filePath: file,
    fetch,
    currentVersion: overrides.current ?? '0.1.0-beta.1',
    keys: KEYS,
    platform: overrides.platform ?? 'linux',
    arch: 'x64',
    enabledByDefault: overrides.enabled ?? true,
    now: () => now,
  });
}

describe('Prüfung der Update-Datei', () => {
  it('nimmt eine gültig signierte Version an und merkt sie sich als höchste', async () => {
    const fetch = signedRelease('0.1.0-beta.2');
    const state = await checker(fetch).check(true);
    expect(state.available).toEqual({
      version: '0.1.0-beta.2',
      tag: 'v0.1.0-beta.2',
      url: page('v0.1.0-beta.2'),
      prerelease: true,
      signature: 'valid',
      size: 1000,
    });
    expect(state.rejected).toBeNull();
    // Liste, Update-Datei, Signatur; kein Paket.
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(JSON.parse(await readFile(file, 'utf8')).highestSeen).toBe('0.1.0-beta.2');
  });

  it('weist ohne Update-Datei weiter mit Link auf die Version hin', async () => {
    const fetch = vi.fn<UpdateFetch>(async () => releases('v0.1.0-beta.2'));
    const state = await checker(fetch).check(true);
    expect(state.available?.signature).toBe('missing');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(await readFile(file, 'utf8')).highestSeen).toBeNull();
  });

  const version = '0.2.0-beta.1';
  it.each([
    ['einen falschen Schlüssel', signedRelease(version, { key: foreign }), 'signature'],
    [
      'ein geändertes Byte',
      signedRelease(version, {
        files: {
          [UPDATE_MANIFEST_NAME]: manifestOf(version).replace('"size":1000', '"size":1001'),
        },
      }),
      'signature',
    ],
    [
      'eine unlesbare Signatur',
      signedRelease(version, { files: { [UPDATE_SIGNATURE_NAME]: 'keine Signatur' } }),
      'signature',
    ],
    [
      'eine fehlende Signatur',
      signedRelease(version, { files: { [UPDATE_SIGNATURE_NAME]: null } }),
      'incomplete',
    ],
    [
      'eine fehlende Update-Datei',
      signedRelease(version, { files: { [UPDATE_MANIFEST_NAME]: null } }),
      'incomplete',
    ],
    [
      'eine andere App',
      signedRelease(version, { manifest: manifestOf(version, { app: 'app.andere.desktop' }) }),
      'app',
    ],
    [
      'eine Update-Datei von einem anderen Release',
      signedRelease(version, { manifest: manifestOf('0.1.0-beta.2') }),
      'version',
    ],
    [
      'eine übergroße Update-Datei',
      signedRelease(version, { manifest: manifestOf(version, { note: 'x'.repeat(70_000) }) }),
      'format',
    ],
  ])('lehnt %s ab und weist nicht darauf hin', async (_name, fetch, reason) => {
    const state = await checker(fetch).check(true);
    expect(state.available).toBeNull();
    expect(state.rejected).toEqual({ version, reason });
    expect(state.error).toBeNull();
    // Eine Fälschung darf die Grenze nicht verschieben, sonst sperrte sie echte Updates aus.
    expect(JSON.parse(await readFile(file, 'utf8')).highestSeen).toBeNull();
  });

  it('lehnt eine Beta ab, die sich für stabile Nutzer als stabil ausgibt', async () => {
    const response = signedRelease('0.2.0', { manifest: manifestOf('0.2.0', { channel: 'beta' }) });
    const state = await checker(response, { current: '0.1.0' }).check(true);
    expect(state.rejected).toEqual({ version: '0.2.0', reason: 'format' });
    const beta = await checker(signedRelease('0.2.0-beta.1'), { current: '0.1.0' }).check(true);
    expect(beta).toMatchObject({ available: null, rejected: null });
  });

  it('lehnt nach einer neueren signierten Version ältere ab, auch nach einem Neustart', async () => {
    await checker(signedRelease('0.3.0')).check(true);
    const older = await checker(signedRelease('0.2.0')).check(true);
    expect(older).toMatchObject({
      available: null,
      rejected: { version: '0.2.0', reason: 'downgrade' },
    });
    const same = await checker(signedRelease('0.3.0')).check(true);
    expect(same).toMatchObject({ available: { version: '0.3.0' }, rejected: null });
  });

  it('verweist auf das Release, wenn es für das System kein Paket gibt', async () => {
    const state = await checker(signedRelease('0.2.0'), { platform: 'darwin' }).check(true);
    expect(state).toMatchObject({
      available: { version: '0.2.0', signature: 'valid' },
      rejected: null,
    });
  });

  it('lässt ohne eingebaute Schlüssel keine Signatur gelten', async () => {
    const instance = new UpdateChecker({
      filePath: file,
      fetch: signedRelease('0.2.0'),
      currentVersion: '0.1.0',
      keys: [],
      platform: 'linux',
      arch: 'x64',
      enabledByDefault: true,
    });
    expect((await instance.check(true)).rejected?.reason).toBe('signature');
  });

  it('behandelt einen Netzfehler beim Laden der Update-Datei nicht als Fälschung', async () => {
    const online = signedRelease('0.2.0');
    const state = await checker(async (url, init) => {
      if (url !== PROJECT_RELEASES_API) throw new TypeError('net::ERR_CONNECTION_RESET');
      return online(url, init);
    }).check(false);
    expect(state).toMatchObject({ available: null, rejected: null, lastCheck: null });
    expect(state.error?.code).toBe('network');
  });

  it('verwirft eine Update-Datei, die nicht von GitHub kommt', async () => {
    const online = signedRelease('0.2.0');
    const state = await checker(async (url, init) => {
      const response = await online(url, init);
      if (url !== PROJECT_RELEASES_API) {
        Object.defineProperty(response, 'url', { value: 'https://example.com/mycel-update.json' });
      }
      return response;
    }).check(true);
    expect(state.available).toBeNull();
    expect(state.error).toMatchObject({ code: 'unexpected' });
  });
});

describe('latestPackage', () => {
  it('fragt jedes Mal neu und liefert das Paket aus der signierten Update-Datei', async () => {
    const fetch = signedRelease('0.2.0');
    const instance = checker(fetch);
    await instance.check(true);
    const { package: file } = await instance.latestPackage();
    expect(fetch).toHaveBeenCalledTimes(6);
    expect(file).toEqual({
      version: '0.2.0',
      tag: 'v0.2.0',
      platform: 'linux',
      arch: 'x64',
      name: 'Mycel-0.2.0-x86_64.AppImage',
      size: 1000,
      sha512: 'a'.repeat(128),
    });
  });

  it('liefert nichts, was nur in der Datei im Profil steht oder die Prüfung nicht besteht', async () => {
    await checker(signedRelease('0.2.0')).check(true);
    const offline = checker(async () => {
      throw new TypeError('net::ERR_INTERNET_DISCONNECTED');
    });
    expect(await offline.latestPackage()).toMatchObject({
      state: { available: { version: '0.2.0' }, error: { code: 'network' } },
      package: null,
    });
    const forged = checker(signedRelease('0.2.0', { key: foreign }));
    expect((await forged.latestPackage()).package).toBeNull();
    const withdrawn = checker(async () => releases('v0.1.0-beta.1'));
    expect((await withdrawn.latestPackage()).package).toBeNull();
    const mac = checker(signedRelease('0.2.0'), { platform: 'darwin' });
    expect(await mac.latestPackage()).toMatchObject({
      state: { available: { size: null } },
      package: null,
    });
  });
});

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
    const instance = checker(fetch, { enabled: false });
    registerUpdateIpc({
      ipcMain: { handle: (channel, listener) => handlers.set(channel, listener) },
      checker: instance,
      installer: null,
      send: () => undefined,
      quit: () => undefined,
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
    await expect(call(UPDATE_CHANNELS.installNow)).resolves.toMatchObject({
      install: { phase: 'unavailable' },
    });
    await expect(call(UPDATE_CHANNELS.started)).resolves.toBeNull();
  });

  it('übergeht Versionen ohne Paket für dieses System', async () => {
    const releases = [
      { tag_name: 'v0.4.0', html_url: page('v0.4.0'), assets: [{ name: 'Mycel-0.4.0-arm64.dmg' }] },
      {
        tag_name: 'v0.3.0',
        html_url: page('v0.3.0'),
        assets: [{ name: 'Mycel-0.3.0-android.apk' }],
      },
    ];
    const instance = new UpdateChecker({
      filePath: file,
      fetch: async () => new Response(JSON.stringify(releases)),
      currentVersion: '0.2.0',
      keys: KEYS,
      platform: 'android',
      arch: 'arm64',
      enabledByDefault: true,
      packageName: (version) => `Mycel-${version}-android.apk`,
    });
    expect((await instance.check(true)).available?.version).toBe('0.3.0');
  });
});
