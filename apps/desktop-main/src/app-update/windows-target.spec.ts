import { existsSync, readFileSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { WINDOWS_INSTALL_GUID, WindowsTarget, type WindowsInstallation } from './windows-target';

let dir: string;
let tempFolder: string;
let installation: WindowsInstallation;

beforeEach(async () => {
  dir = await realpath(await mkdtemp(path.join(tmpdir(), 'mycel-windows-')));
  tempFolder = path.join(dir, 'Temp');
  const folder = path.join(dir, 'Programme', 'Mycel');
  await mkdir(folder, { recursive: true });
  await mkdir(tempFolder);
  await writeFile(path.join(folder, 'Uninstall Mycel.exe'), '');
  installation = {
    execPath: path.join(folder, 'Mycel.exe'),
    localAppData: path.join(dir, 'Local'),
    tempFolder,
    isRegistered: vi.fn(async () => true),
    relaunch: vi.fn(),
  };
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

// Den echten Installer prüft windows-update.e2e.ts.
describe('Installation unter Windows', () => {
  it('kennt den Eintrag, unter dem sich der Installer den Ordner merkt', () => {
    const config = parse(
      readFileSync(new URL('../../../../electron-builder.yml', import.meta.url), 'utf8'),
    ) as { nsis: { guid: string } };
    expect(config.nsis.guid).toBe(WINDOWS_INSTALL_GUID);
  });

  it('gilt nur, wenn Mycel vom Installer stammt und in dessen Ordner liegt', async () => {
    const target = WindowsTarget.detect(installation)!;
    expect(await target.isWritable()).toBe(true);
    expect(installation.isRegistered).toHaveBeenCalledWith(path.dirname(installation.execPath));

    expect(WindowsTarget.detect({ ...installation, localAppData: '' })).toBeNull();
    await rm(path.join(path.dirname(installation.execPath), 'Uninstall Mycel.exe'));
    expect(WindowsTarget.detect(installation)).toBeNull();
  });

  it('lädt außerhalb des Programmordners, räumt dort auf und lädt danach wieder', async () => {
    const target = WindowsTarget.detect(installation)!;
    await target.prepareDownload();
    await writeFile(target.downloadPath, 'Installer');
    await writeFile(path.join(path.dirname(target.downloadPath), 'installer.exe'), 'Kopie');
    expect(target.downloadPath.startsWith(target.folder)).toBe(false);

    await target.cleanUp();
    await target.prepareDownload();
    expect(existsSync(target.downloadPath)).toBe(false);
    expect(existsSync(path.dirname(target.downloadPath))).toBe(true);
  });

  // Ein Skript steht für den Installer; Windows startete es nicht.
  it.skipIf(process.platform === 'win32')(
    'startet den Installer still und außerhalb des Programmordners',
    async () => {
      const target = WindowsTarget.detect(installation)!;
      const log = path.join(tempFolder, 'aufruf');
      await target.prepareDownload();
      await writeFile(
        target.downloadPath,
        '#!/bin/sh\necho "$PWD $*" > aufruf.neu\nmv aufruf.neu aufruf\n',
      );
      await chmod(target.downloadPath, 0o755);

      expect(await target.install(true)).toBeGreaterThan(0);
      await vi.waitFor(() => expect(existsSync(log)).toBe(true));
      expect(await readFile(log, 'utf8')).toBe(
        `${tempFolder} /S /currentuser --updated --force-run\n`,
      );
      await rm(log);
      await target.install(false);
      await vi.waitFor(() => expect(existsSync(log)).toBe(true));
      expect(await readFile(log, 'utf8')).toBe(`${tempFolder} /S /currentuser --updated\n`);
    },
  );

  it.skipIf(process.platform === 'win32')('meldet, wenn das System ihn nicht startet', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const target = WindowsTarget.detect(installation)!;
    await target.prepareDownload();
    await writeFile(target.downloadPath, '', { mode: 0o600 });
    await expect(target.install(true)).rejects.toMatchObject({ detail: { code: 'blocked' } });
  });
});
