import {
  UPDATE_CHANNELS,
  type UpdateCheckState,
  type UpdateInstallState,
  type UpdateState,
} from '@mycel/core';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstallTarget } from './install-target';
import type { UpdateChecker, UpdateFetch, VerifiedPackage } from './update-checker';
import { UpdateInstaller, type UpdateInstallerOptions } from './update-installer';
import { registerUpdateIpc } from './update-ipc';

const CONTENT = Buffer.from('Inhalt der neuen Version, in mehreren Stücken geladen');
const PACKAGE: VerifiedPackage = {
  version: '0.2.0',
  tag: 'v0.2.0',
  platform: 'linux',
  arch: 'x64',
  name: 'Mycel-0.2.0-x86_64.AppImage',
  size: CONTENT.length,
  sha512: createHash('sha512').update(CONTENT).digest('hex'),
};
const PACKAGE_URL =
  'https://github.com/BitShiftDev/mycel/releases/download/v0.2.0/Mycel-0.2.0-x86_64.AppImage';

const CHECKED: UpdateCheckState = {
  current: '0.1.0',
  enabled: true,
  lastCheck: 1,
  available: null,
  rejected: null,
  notified: null,
  error: null,
};

let dir: string;
let installed: string;
let downloadPath: string;
let outcomePath: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mycel-installer-'));
  installed = path.join(dir, 'Mycel.AppImage');
  downloadPath = path.join(dir, '.Mycel.AppImage.update');
  outcomePath = path.join(dir, 'update-install.json');
  await writeFile(installed, 'alt');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

/** Antwort in Stücken; `end` legt fest, was nach dem letzten kommt. */
function chunked(content: Buffer, end: 'close' | 'hang' | 'break' = 'close'): Response {
  const chunks = [content.subarray(0, 10), content.subarray(10)];
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks.shift();
        if (chunk) return controller.enqueue(new Uint8Array(chunk));
        if (end === 'close') return controller.close();
        if (end === 'break') return controller.error(new TypeError('net::ERR_CONNECTION_RESET'));
        return new Promise<void>(() => undefined);
      },
    }),
  );
}

function setup(
  options: Partial<Omit<UpdateInstallerOptions, 'target'>> & {
    file?: VerifiedPackage | null;
    checked?: Partial<UpdateCheckState>;
    target?: Partial<InstallTarget>;
  } = {},
) {
  const { file = PACKAGE, checked, target: targetOverrides, ...rest } = options;
  const target = {
    downloadPath,
    folder: dir,
    installsAfterExit: false,
    isWritable: vi.fn(async () => true),
    requiredSpace: vi.fn<InstallTarget['requiredSpace']>((stage, bytes) =>
      stage === 'download' ? [{ folder: dir, bytes }] : [],
    ),
    prepareDownload: vi.fn(async () => undefined),
    install: vi.fn<InstallTarget['install']>(async () => {
      await writeFile(installed, await readFile(downloadPath));
      await rm(downloadPath);
      return null;
    }),
    cleanUp: vi.fn(async () => undefined),
    relaunchAfterExit: vi.fn(),
    ...targetOverrides,
  };
  const latestPackage = vi.fn(async () => ({ state: { ...CHECKED, ...checked }, package: file }));
  const fetch = vi.fn<UpdateFetch>(async () => chunked(CONTENT));
  const installer = new UpdateInstaller({
    checker: { latestPackage },
    fetch,
    target,
    outcomePath,
    currentVersion: '0.1.0',
    freeSpace: async () => 10 ** 12,
    ...rest,
  });
  const phases: string[] = [];
  // `state()` antwortet erst im nächsten Takt; hier zählt der Stand im Augenblick der Meldung.
  installer.onChange(() => {
    phases.push((installer as unknown as { phase: UpdateInstallState }).phase.phase);
  });
  return { installer, target, latestPackage, fetch, phases };
}

describe('Laden', () => {
  it('prüft neu, lädt das Paket der signierten Update-Datei und meldet jeden Schritt', async () => {
    const { installer, latestPackage, fetch, phases } = setup();
    await installer.start();
    expect(latestPackage).toHaveBeenCalledOnce();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([PACKAGE_URL]);
    expect(phases).toEqual(['checking', 'downloading', 'ready']);
    expect(await installer.state()).toEqual({
      phase: 'ready',
      version: '0.2.0',
      onQuit: false,
      installsAfterExit: false,
    });
    expect(await readFile(downloadPath)).toEqual(CONTENT);
    expect(await readFile(installed, 'utf8')).toBe('alt');
  });

  it.each([
    ['eine andere Prüfsumme', { file: { ...PACKAGE, sha512: 'a'.repeat(128) } }, 'forged'],
    ['mehr Daten als angegeben', { file: { ...PACKAGE, size: 20 } }, 'forged'],
    ['zu wenige Daten', { file: { ...PACKAGE, size: 1000 } }, 'network'],
    [
      'eine ungültige Signatur',
      {
        file: null,
        checked: { rejected: { version: '0.2.0', reason: 'signature' as const } },
      },
      'forged',
    ],
    [
      'einen Fehler bei der Prüfung',
      { file: null, checked: { error: { code: 'http' as const, status: 500 } } },
      'check',
    ],
    ['ein zurückgezogenes Release', { file: null }, 'gone'],
    ['zu wenig Platz', { freeSpace: async () => 1000 }, 'disk-full'],
    ['einen Abriss der Verbindung', { fetch: async () => chunked(CONTENT, 'break') }, 'network'],
    [
      'eine stehende Verbindung',
      { fetch: async () => chunked(CONTENT, 'hang'), stallTimeoutMs: 30 },
      'network',
    ],
    ['eine gelöschte Datei', { fetch: async () => new Response('', { status: 404 }) }, 'gone'],
    [
      'eine Antwort von woanders',
      {
        fetch: async () =>
          Object.defineProperty(chunked(CONTENT), 'url', { value: 'https://example.com/x' }),
      },
      'unexpected',
    ],
  ])('lehnt %s ab und räumt auf', async (_name, options, code) => {
    const { installer } = setup(options);
    await installer.start();
    expect(await installer.state()).toMatchObject({ phase: 'idle', error: { code } });
    expect(existsSync(downloadPath)).toBe(false);
    expect(installer.schedule('restart')).toBe(false);
    expect(installer.beforeExit()).toBeNull();
    expect(await readFile(installed, 'utf8')).toBe('alt');
  });

  it('meldet einen Ordner, der inzwischen gesperrt ist', async () => {
    const isWritable = vi.fn(async () => false).mockResolvedValueOnce(true);
    const { installer } = setup({ target: { isWritable } });
    await installer.start();
    expect(await installer.state()).toEqual({
      phase: 'idle',
      error: { code: 'not-writable', folder: dir },
    });
  });

  it('bricht ab, löscht das Geladene und lädt danach von vorn', async () => {
    const fetch = vi
      .fn<UpdateFetch>(async () => chunked(CONTENT))
      .mockResolvedValueOnce(chunked(CONTENT, 'hang'));
    const { installer } = setup({ fetch });
    const first = installer.start();
    await vi.waitFor(() => expect(existsSync(downloadPath)).toBe(true));
    installer.cancel();
    expect(await installer.state()).toEqual({ phase: 'idle', error: null });
    // Sofort noch einmal: Der abgebrochene Download darf die neue Datei nicht löschen.
    await Promise.all([first, installer.start()]);
    expect(await installer.state()).toMatchObject({ phase: 'ready' });
    expect(await readFile(downloadPath)).toEqual(CONTENT);
  });

  it('lädt nicht zweimal gleichzeitig', async () => {
    const { installer, fetch } = setup();
    await Promise.all([installer.start(), installer.start()]);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('bietet nichts an, wo Mycel sich nicht ersetzen kann', async () => {
    const readOnly = setup({ target: { isWritable: async () => false } });
    await readOnly.installer.start();
    expect(await readOnly.installer.state()).toEqual({ phase: 'unavailable' });
    expect(readOnly.fetch).not.toHaveBeenCalled();
    const source = new UpdateInstaller({
      checker: { latestPackage: readOnly.latestPackage },
      fetch: readOnly.fetch,
      target: null,
      outcomePath,
      currentVersion: '0.1.0',
    });
    expect(await source.state()).toEqual({ phase: 'unavailable' });
    expect(source.beforeExit()).toBeNull();
  });

  it('löscht beim Start den Rest eines Downloads, den ein Absturz unterbrach', async () => {
    await writeFile(downloadPath, 'halb');
    await setup().installer.state();
    expect(existsSync(downloadPath)).toBe(false);
  });
});

describe('Installieren beim Beenden', () => {
  it('setzt die Version ein, startet neu und sagt es danach einmal', async () => {
    const { installer, target } = setup();
    await installer.start();
    expect(installer.schedule('restart')).toBe(true);
    const pending = installer.beforeExit();
    // Electron meldet das Beenden in der Zwischenzeit womöglich noch einmal.
    expect(installer.beforeExit()).toBe(pending);
    await pending;
    expect(installer.beforeExit()).toBeNull();
    expect(await readFile(installed)).toEqual(CONTENT);
    expect(target.relaunchAfterExit).toHaveBeenCalledOnce();

    const next = setup({ currentVersion: '0.2.0' });
    expect(await next.installer.started()).toEqual({ kind: 'updated', version: '0.2.0' });
    expect(next.target.cleanUp).toHaveBeenCalledOnce();
    expect(await next.installer.started()).toBeNull();
    expect(await setup({ currentVersion: '0.2.0' }).installer.started()).toBeNull();
  });

  it('startet nicht neu, wenn man nur beim Beenden aktualisieren wollte', async () => {
    const { installer, target } = setup();
    await installer.start();
    installer.schedule('install');
    expect(await installer.state()).toMatchObject({ onQuit: true });
    await installer.beforeExit();
    expect(target.install).toHaveBeenCalledOnce();
    expect(target.relaunchAfterExit).not.toHaveBeenCalled();
  });

  it('installiert ohne Auftrag nichts und räumt das Geladene weg', async () => {
    const { installer, target } = setup();
    await installer.start();
    expect(installer.beforeExit()).toBeNull();
    expect(target.install).not.toHaveBeenCalled();
    expect(existsSync(downloadPath)).toBe(false);
  });

  it('lässt das Update nach „Zurück zu Mycel“ fallen', async () => {
    const { installer, target } = setup();
    await installer.start();
    installer.schedule('restart');
    installer.unschedule();
    expect(await installer.state()).toMatchObject({ phase: 'ready', onQuit: false });
    expect(installer.beforeExit()).toBeNull();
    expect(target.install).not.toHaveBeenCalled();
  });

  it('prüft direkt vor dem Einsetzen noch einmal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { installer, target } = setup();
    await installer.start();
    await writeFile(downloadPath, Buffer.from(CONTENT).fill('x'));
    installer.schedule('restart');
    await installer.beforeExit();
    expect(target.install).not.toHaveBeenCalled();
    expect(existsSync(downloadPath)).toBe(false);
    // Wer neu starten wollte, bekommt die alte Version zurück, und die nennt den Grund.
    expect(target.relaunchAfterExit).toHaveBeenCalledOnce();
    expect(await setup().installer.started()).toEqual({
      kind: 'failed',
      version: '0.2.0',
      error: { code: 'forged' },
    });
  });

  it('meldet eine volle Platte beim Sichern der alten Version', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const full = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
    const { installer } = setup({
      target: {
        install: async () => {
          throw full;
        },
      },
    });
    await installer.start();
    installer.schedule('install');
    await installer.beforeExit();
    const next = setup();
    expect(await next.installer.started()).toMatchObject({ error: { code: 'disk-full' } });
    expect(next.target.cleanUp).not.toHaveBeenCalled();
  });

  it('räumt die Sicherung nicht weg, solange die alte Version läuft', async () => {
    const { installer } = setup();
    await installer.start();
    installer.schedule('install');
    await installer.beforeExit();
    // Die neue startet nicht, also öffnet man die gesicherte alte.
    const old = setup();
    expect(await old.installer.started()).toBeNull();
    expect(old.target.cleanUp).not.toHaveBeenCalled();
    const updated = setup({ currentVersion: '0.2.0' });
    expect(await updated.installer.started()).toMatchObject({ kind: 'updated' });
  });
});

describe('Installer, der erst nach dem Beenden arbeitet', () => {
  /** Übergibt an diesen Testprozess: Der läuft, solange der Test läuft. */
  const handOver = (pid = process.pid) => ({
    installsAfterExit: true,
    install: vi.fn<InstallTarget['install']>(async () => pid),
  });

  async function update(plan: 'install' | 'restart', target = handOver()) {
    const running = setup({ target });
    await running.installer.start();
    running.installer.schedule(plan);
    await running.installer.beforeExit();
    return running;
  }

  it('überlässt ihm den Neustart und meldet den Erfolg erst in der neuen Version', async () => {
    const { installer, target } = await update('restart');
    expect(await installer.state()).toMatchObject({ phase: 'ready', installsAfterExit: true });
    expect(target.install).toHaveBeenCalledWith(true);
    expect(target.relaunchAfterExit).not.toHaveBeenCalled();

    const next = setup({ currentVersion: '0.2.0' });
    expect(await next.installer.isBeingReplaced()).toBe(false);
    expect(await next.installer.started()).toEqual({ kind: 'updated', version: '0.2.0' });
    expect(next.target.cleanUp).toHaveBeenCalledOnce();
  });

  it('erkennt an der alten Version, dass er nicht fertig wurde', async () => {
    await update('install');
    const old = setup();
    expect(await old.installer.started()).toEqual({
      kind: 'failed',
      version: '0.2.0',
      error: { code: 'interrupted' },
    });
    expect(await setup().installer.started()).toBeNull();

    // Inzwischen von Hand auf eine noch neuere Version gewechselt.
    await update('install');
    expect(await setup({ currentVersion: '0.3.0' }).installer.started()).toBeNull();
  });

  it('erkennt, dass er noch läuft, wenn man die alte Version wieder öffnet', async () => {
    expect(await setup().installer.isBeingReplaced()).toBe(false);
    await update('install');
    expect(await setup().installer.isBeingReplaced()).toBe(true);

    // Die Nummer eines beendeten Prozesses kann längst einem anderen Programm gehören.
    const longAgo = new Date(Date.now() - 60 * 60_000);
    await utimes(outcomePath, longAgo, longAgo);
    expect(await setup().installer.isBeingReplaced()).toBe(false);

    const ended = spawnSync(process.execPath, ['--version']).pid;
    await update('install', handOver(ended));
    expect(await setup().installer.isBeingReplaced()).toBe(false);
  });

  it('prüft den Platz vor dem Start des Installers noch einmal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const freeSpace = vi.fn(async () => 10 ** 12);
    const { installer, target } = setup({
      freeSpace,
      target: { ...handOver(), requiredSpace: () => [{ folder: dir, bytes: 1000 }] },
    });
    await installer.start();
    installer.schedule('restart');
    freeSpace.mockResolvedValue(1000);
    await installer.beforeExit();
    expect(target.install).not.toHaveBeenCalled();
    expect(target.relaunchAfterExit).toHaveBeenCalledOnce();
    expect(await setup().installer.started()).toMatchObject({ error: { code: 'disk-full' } });
  });
});

describe('Kanäle', () => {
  it('laden, melden und installieren, ohne Angaben des Renderers zu übernehmen', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const { installer, fetch } = setup();
    const sent: UpdateState[] = [];
    const quit = vi.fn();
    registerUpdateIpc({
      ipcMain: { handle: (channel, listener) => handlers.set(channel, listener) },
      checker: { status: async () => CHECKED } as unknown as UpdateChecker,
      installer,
      send: (_channel, state) => sent.push(state),
      quit,
    });
    const call = async (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);

    await call(UPDATE_CHANNELS.installNow);
    await call(UPDATE_CHANNELS.download, 'https://example.com/boese.AppImage');
    await vi.waitFor(() => expect(sent.at(-1)?.install.phase).toBe('ready'));
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([PACKAGE_URL]);
    // Vor dem Download lag nichts bereit, also beendete der Klick auch nichts.
    expect(quit).not.toHaveBeenCalled();

    await expect(call(UPDATE_CHANNELS.installNow)).resolves.toMatchObject({
      install: { phase: 'ready', onQuit: true },
    });
    await vi.waitFor(() => expect(quit).toHaveBeenCalledOnce());
  });
});
