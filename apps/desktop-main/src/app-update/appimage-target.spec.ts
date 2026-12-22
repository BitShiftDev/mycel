import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AppImageTarget,
  cleanEnvironment,
  findAppImage,
  relaunchCommand,
  type AppImageProcess,
} from './appimage-target';

let dir: string;
let appImage: string;
let mount: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mycel-appimage-'));
  appImage = path.join(dir, 'Mycel.AppImage');
  mount = path.join(dir, '.mount_Mycel');
  await writeFile(appImage, 'alt', { mode: 0o755 });
  await mkdir(mount);
  await writeFile(path.join(mount, 'mycel'), '');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const running = (overrides: Partial<AppImageProcess> = {}): AppImageProcess => ({
  env: { APPIMAGE: appImage, APPDIR: mount },
  execPath: path.join(mount, 'mycel'),
  args: [],
  pid: 100,
  ppid: 99,
  ...overrides,
});

// Eine AppImage gibt es nur unter Linux; Links und Rechte verhalten sich unter Windows anders.
describe.skipIf(process.platform === 'win32')('AppImage', () => {
  it('erkennt die AppImage, auch hinter einem symbolischen Link', async () => {
    expect(findAppImage(running())).toBe(appImage);
    const shortcut = path.join(dir, 'mycel-starter');
    await symlink(appImage, shortcut);
    expect(findAppImage(running({ env: { APPIMAGE: shortcut, APPDIR: mount } }))).toBe(appImage);
  });

  it('hält die AppImage eines anderen Programms nicht für die eigene', () => {
    // Mycel aus dem Quelltext, gestartet im Terminal einer anderen AppImage.
    expect(findAppImage(running({ execPath: process.execPath }))).toBeNull();
    expect(findAppImage(running({ env: {} }))).toBeNull();
    expect(
      findAppImage(running({ env: { APPIMAGE: `${appImage}.weg`, APPDIR: mount } })),
    ).toBeNull();
  });

  it('ersetzt die Datei unter demselben Namen und behält die alte bis zum Aufräumen', async () => {
    const target = AppImageTarget.detect(running())!;
    expect(await target.isWritable()).toBe(true);
    await writeFile(target.downloadPath, 'neu', { mode: 0o600 });
    // Rest eines früheren Updates.
    await writeFile(target.backupPath, 'uralt');

    await target.install();
    expect(await readFile(appImage, 'utf8')).toBe('neu');
    expect((await stat(appImage)).mode & 0o777).toBe(0o755);
    expect(await readFile(path.join(dir, 'Mycel.vorher.AppImage'), 'utf8')).toBe('alt');

    await target.removeBackup();
    expect((await readdir(dir)).sort()).toEqual(['.mount_Mycel', 'Mycel.AppImage']);
  });

  it('lässt die alte Version stehen, wenn das neue Paket fehlt', async () => {
    const target = AppImageTarget.detect(running())!;
    await expect(target.install()).rejects.toThrow('ENOENT');
    expect(await readFile(appImage, 'utf8')).toBe('alt');
  });

  it('startet mit denselben Argumenten neu, ohne FUSE erst nach dem Elternprozess', () => {
    const plain = relaunchCommand(appImage, running({ args: ['--no-sandbox'] }));
    expect(plain.args.slice(3)).toEqual(['100', '--', appImage, '--no-sandbox']);

    const extracted = relaunchCommand(
      appImage,
      running({ env: { APPDIR: '/tmp/appimage_extracted_0dfa' } }),
    );
    expect(extracted.args.slice(3)).toEqual([
      '100',
      '99',
      '--',
      appImage,
      '--appimage-extract-and-run',
    ]);
  });

  it('nimmt Ordner der alten AppImage aus der Umgebung', () => {
    expect(
      cleanEnvironment({
        APPIMAGE: appImage,
        APPDIR: mount,
        HOME: '/home/ich',
        PATH: `${mount}:${mount}/usr/sbin:/usr/bin`,
        LD_LIBRARY_PATH: `${mount}/usr/lib`,
      }),
    ).toEqual({ HOME: '/home/ich', PATH: '/usr/bin' });
  });
});
