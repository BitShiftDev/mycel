import { staleLockMessage } from '@mycel/core';
import { execFileSync } from 'node:child_process';
import {
  appendFile,
  chmod,
  mkdir,
  readdir,
  rename,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { STALE_LOCK_MS } from './stale-locks';
import {
  day,
  desktop,
  Device,
  expectSame,
  folder,
  laptop,
  server,
  start,
  useDevices,
} from './testing/devices';

describe('GitSync: Schutz vor Verlust', { timeout: 60_000 }, () => {
  useDevices();

  it('beginnt von vorn, wenn ein anderes Gerät zwischendurch hochlädt', async () => {
    await start({ 'Notiz.md': 'x' });
    await laptop.write('Laptop.md', 'l');
    await desktop.write('Desktop.md', 'd');
    let isFirst = true;
    const report = await laptop.run({
      target: () => laptop.sync.target(),
      prepare: () => laptop.sync.prepare(),
      apply: () => laptop.sync.apply(),
      publish: async () => {
        if (isFirst) await desktop.run();
        isFirst = false;
        return laptop.sync.publish();
      },
      unlock: () => laptop.sync.unlock(),
    });
    expect(report).toMatchObject({ sent: 1, received: 1 });
    await desktop.run();
    await expectSame();
  });

  it('verliert nichts, was sich während des Abgleichs ändert', async () => {
    await start({ 'A.md': 'eins\nzwei', 'B.md': 'b', 'C.md': 'c', 'D.md': 'd' });
    await laptop.write('A.md', 'eins\nLaptop');
    await laptop.write('B.md', 'Laptop');
    await rm(laptop.file('C.md'));
    await laptop.write('D.md', 'Laptop');
    await laptop.write('E.md', 'Laptop');
    await laptop.run();

    await desktop.sync.prepare();
    await desktop.write('A.md', 'Desktop\nzwei');
    await desktop.write('B.md', 'Desktop');
    await desktop.write('C.md', 'Desktop');
    await rm(desktop.file('D.md'));
    await desktop.write('E.md', 'Desktop');
    const { conflicts } = await desktop.sync.apply();
    await desktop.sync.publish();
    expect(await desktop.read('A.md')).toBe('Desktop\nLaptop');
    expect(await desktop.read('B.md')).toBe('Desktop');
    expect(await desktop.read('C.md')).toBe('Desktop');
    expect(await desktop.read('D.md')).toBe('Laptop');
    expect(conflicts.map(({ path: name }) => name).sort()).toEqual(['B.md', 'E.md']);
    expect(await desktop.read(`B (Konflikt, Laptop, ${day}).md`)).toBe('Laptop');

    await desktop.run();
    await laptop.run();
    await expectSame();
    expect(await laptop.read('C.md')).toBe('Desktop');
  });

  it('erkennt eine alte Sperre und entfernt nur sie', async () => {
    await start({ 'Notiz.md': 'x' });
    await laptop.write('Notiz.md', 'y');
    const lock = laptop.file('.git/index.lock');
    await writeFile(lock, '');
    // Eben erst angelegt: Da arbeitet vermutlich noch jemand.
    await expect(laptop.run()).rejects.toThrow('gleich noch einmal');
    await laptop.sync.unlock();
    expect((await stat(lock)).isFile()).toBe(true);

    const old = new Date(Date.now() - STALE_LOCK_MS - 60_000);
    await utimes(lock, old, old);
    await expect(laptop.run()).rejects.toThrow(staleLockMessage());
    await laptop.sync.unlock();
    await expect(stat(lock)).rejects.toThrow('ENOENT');
    expect(await laptop.run()).toMatchObject({ sent: 1 });
    expect(await laptop.read('Notiz.md')).toBe('y');
  });

  it('macht nach einem Abbruch mitten im Übernehmen richtig weiter', async () => {
    await start({ 'A/a.md': 'alt', 'B/b.md': 'alt' });
    await laptop.write('A/a.md', 'neuer');
    await laptop.write('B/b.md', 'neuer');
    await laptop.run();
    const before = desktop.git('rev-parse', 'HEAD');
    await desktop.sync.prepare();
    await rm(desktop.file('B'), { recursive: true });
    await writeFile(desktop.file('B'), 'Datei statt Ordner');
    await expect(desktop.sync.apply()).rejects.toThrow('„B/b.md“ ließ sich nicht übernehmen');
    expect(desktop.git('rev-parse', 'HEAD')).toBe(before);
    expect(await desktop.read('A/a.md')).toBe('neuer');
    await rm(desktop.file('B'));
    await desktop.write('B/b.md', 'alt');
    expect((await desktop.run()).conflicts).toEqual([]);
    await laptop.run();
    expect(await desktop.read('A/a.md')).toBe('neuer');
    expect(await desktop.read('B/b.md')).toBe('neuer');
    await expectSame();
  });

  it('schreibt nicht durch einen Link aus dem Vault hinaus', async () => {
    await start({ 'Notiz.md': 'x' });
    const outside = path.join(folder, 'außen');
    await mkdir(outside);
    await laptop.write('Ordner/geheim.md', 'fremd');
    await laptop.run();
    await symlink(outside, desktop.file('Ordner'));
    await desktop.run();
    expect(await desktop.read('Ordner/geheim.md')).toBe('fremd');
    expect(await readdir(outside)).toEqual([]);
  });

  it('behält Rechte, Zeilenenden und die Einstellungen für das Auschecken', async () => {
    await start({ 'skript.sh': 'a\n', 'win.md': 'eins\r\nzwei\r\ndrei\r\n' });
    desktop.git('config', 'core.autocrlf', 'true');
    await chmod(laptop.file('skript.sh'), 0o755);
    await laptop.write('neu.md', 'a\nb\n');
    await laptop.write('win.md', 'EINS\r\nzwei\r\ndrei\r\n');
    await laptop.run();
    await desktop.write('win.md', 'eins\r\nzwei\r\nDREI\r\n');
    await desktop.run();
    expect((await stat(desktop.file('skript.sh'))).mode & 0o111).not.toBe(0);
    expect(await desktop.read('neu.md')).toBe('a\r\nb\r\n');
    expect(await desktop.read('win.md')).toBe('EINS\r\nzwei\r\nDREI\r\n');
    expect(desktop.git('status', '--porcelain')).toBe('');
  });

  it('lädt auch in ein leeres Repository und richtet die Gegenstelle ein', async () => {
    const root = path.join(folder, 'Neu');
    execFileSync('git', ['init', '--quiet', '--initial-branch=notizen', root]);
    const device = new Device(root, 'Neu');
    await expect(device.sync.target()).rejects.toThrow('kennt noch keinen Server');
    device.git('remote', 'add', 'origin', server);
    expect(await device.run()).toMatchObject({ sent: 0 });
    await device.write('Notiz.md', 'x');
    expect(await device.run()).toMatchObject({ sent: 1 });
    expect(device.git('rev-parse', '--abbrev-ref', '@{upstream}')).toBe('origin/notizen');
    expect(await device.sync.target()).toEqual({ address: server, branch: 'notizen' });
  });

  describe('lehnt ab', () => {
    beforeEach(() => start({ 'Notiz.md': 'eins' }));

    it('wenn ein Merge läuft', async () => {
      await writeFile(laptop.file('.git/MERGE_HEAD'), laptop.git('rev-parse', 'HEAD'));
      await expect(laptop.run()).rejects.toThrow('läuft noch ein Merge');
    });

    it('wenn kein Branch aktiv ist', async () => {
      laptop.git('checkout', '-q', '--detach');
      await expect(laptop.run()).rejects.toThrow('kein Branch aktiv');
    });

    it('wenn ein vorgemerkter Stand verloren ginge', async () => {
      await laptop.write('Notiz.md', 'vorgemerkt');
      laptop.git('add', 'Notiz.md');
      expect((await laptop.run()).sent).toBe(1);
      await laptop.write('Notiz.md', 'vorgemerkt 2');
      laptop.git('add', 'Notiz.md');
      await laptop.write('Notiz.md', 'im Ordner');
      await expect(laptop.run()).rejects.toThrow('„Notiz.md“ ist in Git ein anderer Stand');
      laptop.git('reset', '-q');
      laptop.git('rm', '-q', '--cached', 'Notiz.md');
      await expect(laptop.run()).rejects.toThrow('„Notiz.md“ ist in Git ein anderer Stand');
    });

    it('in einem Unterordner und ohne Repository', async () => {
      await laptop.write('Ordner/a.md', 'a');
      await expect(new Device(laptop.file('Ordner'), 'L').run()).rejects.toThrow('Unterordner');
      await expect(new Device(folder, 'L').run()).rejects.toThrow('mit keinem Git-Repository');
    });

    it('ohne gemeinsamen Ausgangsstand', async () => {
      const root = path.join(folder, 'Fremd');
      execFileSync('git', ['init', '--quiet', '--initial-branch=main', root]);
      const device = new Device(root, 'Fremd');
      device.git('remote', 'add', 'origin', server);
      await device.write('Notiz.md', 'anders');
      await expect(device.run()).rejects.toThrow('keinen gemeinsamen Ausgangsstand');
      expect(await device.read('Notiz.md')).toBe('anders');
    });
  });

  it('sichert ohne Netz und holt das Hochladen später nach', async () => {
    await start({ 'Notiz.md': 'eins' });
    await rename(server, `${server}.weg`);
    await laptop.write('Notiz.md', 'zwei');
    await expect(laptop.run()).rejects.toThrow('nicht gefunden');
    expect(laptop.git('status', '--porcelain')).toBe('');
    await rename(`${server}.weg`, server);
    await laptop.run();
    await desktop.run();
    expect(await desktop.read('Notiz.md')).toBe('zwei');
  });

  it('räumt nach einem abgelehnten Commit auf', async () => {
    await start({ 'Notiz.md': 'eins' });
    const hook = laptop.file('.git/hooks/pre-commit');
    await mkdir(path.dirname(hook), { recursive: true });
    await writeFile(hook, '#!/bin/sh\necho "error: Regel verletzt" >&2\nexit 1\n', { mode: 0o755 });
    await laptop.write('Notiz.md', 'zwei');
    await expect(laptop.run()).rejects.toThrow('Regel verletzt');
    await appendFile(laptop.file('Notiz.md'), '!');
    await rm(hook);
    expect((await laptop.run()).sent).toBe(1);
  });

  it('hinterlässt keine eigenen Dateien im Git-Verzeichnis', async () => {
    await start({ 'Notiz.md': 'eins' });
    await laptop.write('Notiz.md', 'Laptop');
    await desktop.write('Notiz.md', 'Desktop');
    await laptop.run();
    await desktop.run();
    const names = await readdir(desktop.file('.git'));
    expect(names.filter((name) => name.startsWith('mycel-'))).toEqual([]);
  });
});
