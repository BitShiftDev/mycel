import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  day,
  desktop,
  Device,
  expectSame,
  laptop,
  lines,
  start,
  useDevices,
} from './testing/devices';

describe('GitSync', { timeout: 60_000 }, () => {
  useDevices();

  it('überträgt neue, geänderte und gelöschte Dateien', async () => {
    await start({ 'Notiz.md': 'eins', 'Ordner/Über „uns“.md': 'zwei', 'weg/a.md': 'drei' });
    await expectSame();
    expect(await laptop.run()).toMatchObject({ sent: 0, received: 0, conflicts: [] });

    await laptop.write('Notiz.md', 'eins, geändert');
    await laptop.write('Neu\nzeile.md', 'mit Umbruch im Namen');
    await rm(laptop.file('weg/a.md'));
    expect(await laptop.run()).toMatchObject({ sent: 3, received: 0 });
    expect(await desktop.run()).toMatchObject({ sent: 0, received: 3 });

    await rm(laptop.file('weg'), { recursive: true });
    await expectSame();
    expect(existsSync(desktop.file('weg'))).toBe(false);
    expect(laptop.git('log', '--format=%an <%ae>', '-1')).toBe('Mycel <mycel@localhost>');
  });

  it('führt Änderungen an verschiedenen Zeilen zusammen', async () => {
    await start({ 'Notiz.md': lines(3).join('\n') });
    await laptop.write('Notiz.md', 'Laptop\nZeile 2\nZeile 3');
    await desktop.write('Notiz.md', 'Zeile 1\nDesktop\nZeile 3');
    await laptop.run();
    expect(await desktop.run()).toMatchObject({ sent: 1, received: 1, conflicts: [] });
    await laptop.run();
    expect(await laptop.read('Notiz.md')).toBe('Laptop\nDesktop\nZeile 3');
    await expectSame();
  });

  it('bewahrt bei derselben Zeile beide Fassungen und nennt das andere Gerät', async () => {
    await start({ 'Notiz.md': 'Alt' });
    await laptop.write('Notiz.md', 'Vom Laptop');
    await desktop.write('Notiz.md', 'Vom Desktop');
    await laptop.run();
    const copy = `Notiz (Konflikt, Laptop, ${day}).md`;
    expect((await desktop.run()).conflicts).toEqual([{ path: 'Notiz.md', copy }]);
    await laptop.run();
    expect(await laptop.read('Notiz.md')).toBe('Vom Desktop');
    expect(await laptop.read(copy)).toBe('Vom Laptop');
    await expectSame();
  });

  it('legt bei Binärdateien und strukturierten Formaten die andere Fassung daneben', async () => {
    const image = (value: number) => new Uint8Array([0x89, 0, value]);
    await start({ 'Bild.png': image(1), 'Liste.base': 'a: 1\nb: 1\n' });
    await laptop.write('Bild.png', image(2));
    await laptop.write('Liste.base', 'a: 2\nb: 1\n');
    await desktop.write('Bild.png', image(3));
    await desktop.write('Liste.base', 'a: 1\nb: 2\n');
    await laptop.run();
    expect((await desktop.run()).conflicts).toHaveLength(2);
    await laptop.run();
    expect(new Uint8Array(await readFile(laptop.file('Bild.png')))).toEqual(image(3));
    expect(
      new Uint8Array(await readFile(laptop.file(`Bild (Konflikt, Laptop, ${day}).png`))),
    ).toEqual(image(2));
    expect(await laptop.read('Liste.base')).toBe('a: 1\nb: 2\n');
    await expectSame();
  });

  it('hält ein Kalender-Abo mit neuem Zeitstempel nicht für geändert', async () => {
    const calendar = (stamp: string, title: string) =>
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'BEGIN:VEVENT',
        'UID:1',
        `DTSTAMP:${stamp}`,
        'DTSTART:20270104T100000Z',
        `SUMMARY:${title}`,
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n');
    const file = 'Kalender/Uni.ics';
    await start({ [file]: calendar('20261201T000000Z', 'Alt') });
    await laptop.write(file, calendar('20261202T000000Z', 'Neu'));
    await desktop.write(file, calendar('20261203T000000Z', 'Neu'));
    await laptop.run();
    expect((await desktop.run()).conflicts).toEqual([]);
    await laptop.run();
    await expectSame();

    // Nur eine Seite hat wirklich etwas geändert.
    await laptop.write(file, calendar('20261204T000000Z', 'Neu'));
    await desktop.write(file, calendar('20261205T000000Z', 'Verlegt'));
    await desktop.run();
    expect((await laptop.run()).conflicts).toEqual([]);
    expect(await laptop.read(file)).toContain('Verlegt');
    await desktop.run();
    await expectSame();

    await laptop.write(file, calendar('20261206T000000Z', 'Links'));
    await desktop.write(file, calendar('20261206T000000Z', 'Rechts'));
    await laptop.run();
    expect((await desktop.run()).conflicts).toHaveLength(1);
  });

  it('führt Einstellungen nach Schlüsseln zusammen', async () => {
    const file = '.mycel/hotkeys.json';
    const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
    const key = (name: string) => [{ modifiers: ['Mod'], key: name }];
    await start({ [file]: json({ a: key('1'), b: key('1') }), 'Daten.json': '{"a":1,"b":1}' });
    await laptop.write(file, json({ a: key('2'), b: key('1') }));
    await desktop.write(file, json({ a: key('1'), b: key('1'), c: key('3') }));
    await laptop.write('Daten.json', '{"a":2,"b":1}');
    await desktop.write('Daten.json', '{"a":1,"b":2}');
    await laptop.run();
    // Bei JSON außerhalb der Einstellungen bleiben wie bisher beide Fassungen.
    expect((await desktop.run()).conflicts.map(({ path: each }) => each)).toEqual(['Daten.json']);
    expect(await desktop.read(file)).toBe(json({ a: key('2'), b: key('1'), c: key('3') }));
    await laptop.run();
    await expectSame();

    await laptop.write(file, json({ a: key('4'), b: key('1'), c: key('3') }));
    await desktop.write(file, json({ a: key('5'), b: key('6'), c: key('3') }));
    await desktop.run();
    const copy = `.mycel/hotkeys (Konflikt, Desktop, ${day}).json`;
    expect((await laptop.run()).conflicts).toEqual([{ path: file, copy }]);
    expect(await laptop.read(file)).toBe(json({ a: key('4'), b: key('6'), c: key('3') }));
  });

  it('gleicht Canvas nach Karten ab', async () => {
    const card = (id: string, text: string) => ({
      id,
      type: 'text',
      text,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    });
    const canvas = (a: string, b: string) =>
      JSON.stringify({ nodes: [card('a', a), card('b', b)], edges: [] });
    await start({ 'Tafel.canvas': canvas('1', '1') });
    await laptop.write('Tafel.canvas', canvas('2', '1'));
    await desktop.write('Tafel.canvas', canvas('1', '2'));
    await laptop.run();
    expect((await desktop.run()).conflicts).toEqual([]);
    const { nodes } = JSON.parse(await desktop.read('Tafel.canvas')) as {
      nodes: { text: string }[];
    };
    expect(nodes.map((node) => node.text)).toEqual(['2', '2']);
  });

  it('behält die geänderte Fassung, wenn das andere Gerät die Datei löscht', async () => {
    await start({ 'A.md': 'a', 'B.md': 'b' });
    await rm(laptop.file('A.md'));
    await laptop.write('B.md', 'b geändert');
    await desktop.write('A.md', 'a geändert');
    await rm(desktop.file('B.md'));
    await laptop.run();
    expect((await desktop.run()).kept).toEqual(['A.md', 'B.md']);
    await laptop.run();
    expect(await laptop.read('A.md')).toBe('a geändert');
    expect(await desktop.read('B.md')).toBe('b geändert');
    await expectSame();
  });

  it('folgt verschobenen Notizen und Ordnern', async () => {
    const text = lines(30);
    await start({
      'Notiz.md': text.join('\n'),
      'Alt/eins.md': `${text.join('\n')}1`,
      'Alt/zwei.md': `${text.join('\n')}2`,
    });
    await rename(laptop.file('Notiz.md'), laptop.file('Umbenannt.md'));
    await rename(laptop.file('Alt'), laptop.file('Neu'));
    await laptop.write('Umbenannt.md', ['Laptop', ...text.slice(1)].join('\n'));
    await desktop.write('Notiz.md', [...text.slice(0, -1), 'Desktop'].join('\n'));
    await desktop.write('Alt/drei.md', 'kam dazu');
    await laptop.run();
    expect((await desktop.run()).conflicts).toEqual([]);
    await laptop.run();
    expect(await laptop.files()).toEqual([
      'Neu/drei.md',
      'Neu/eins.md',
      'Neu/zwei.md',
      'Umbenannt.md',
    ]);
    expect(await laptop.read('Umbenannt.md')).toBe(
      ['Laptop', ...text.slice(1, -1), 'Desktop'].join('\n'),
    );
    await expectSame();
  });

  it('behält beide Dateien, wenn eine Notiz an zwei Orte verschoben und geändert wird', async () => {
    const text = lines(30);
    await start({ 'Notiz.md': text.join('\n') });
    for (const device of [laptop, desktop]) {
      await rm(device.file('Notiz.md'));
      await device.write(`${device.name}.md`, [device.name, ...text.slice(1)].join('\n'));
    }
    await laptop.run();
    await desktop.run();
    await laptop.run();
    expect(await laptop.files()).toEqual(['Desktop.md', 'Laptop.md']);
    expect(await laptop.read('Laptop.md')).toMatch(/^Laptop\n/);
    expect(await laptop.read('Desktop.md')).toMatch(/^Desktop\n/);
    await expectSame();
  });

  it('bewahrt beide Fassungen, wenn beide Geräte dieselbe Datei neu anlegen', async () => {
    await start({ 'x.md': 'x' });
    await laptop.write('2026-12-22.md', 'Laptop');
    await desktop.write('2026-12-22.md', 'Desktop');
    await laptop.write('gleich.md', 'gleich');
    await desktop.write('gleich.md', 'gleich');
    await laptop.run();
    expect((await desktop.run()).conflicts).toEqual([
      { path: '2026-12-22.md', copy: `2026-12-22 (Konflikt, Laptop, ${day}).md` },
    ]);
    await laptop.run();
    await expectSame();
  });

  it('überträgt weder Fensterlayout noch Zwischendateien', async () => {
    await start({ 'Notiz.md': 'x' });
    // Ein anderes Programm hatte das Layout schon aufgenommen.
    await laptop.write('.mycel/workspace.json', 'Laptop');
    laptop.git('add', '-A', '--force');
    laptop.git('-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-qm', 'Layout');
    laptop.git('push', '-q');
    await desktop.write('.mycel/workspace.json', 'Desktop');
    await desktop.write('.mycel/appearance.json', '{}');
    await desktop.write('.mycel-00000000-0000-4000-8000-000000000000.tmp', 'halb');
    expect(await desktop.run()).toMatchObject({ sent: 1, conflicts: [], kept: [] });
    await laptop.run();
    await desktop.run();
    expect(await laptop.read('.mycel/workspace.json')).toBe('Laptop');
    expect(await desktop.read('.mycel/workspace.json')).toBe('Desktop');
    expect(laptop.git('ls-files').split('\n')).toEqual(['.mycel/appearance.json', 'Notiz.md']);
    expect(desktop.git('status', '--porcelain')).toBe('');
  });

  it('behält für sich, was nur dieses Gerät betrifft', async () => {
    await start({ 'Notiz.md': 'x' });
    const phone = new Device(laptop.root, 'Handy', { exclude: ['/.trash/'] });
    await phone.write('.trash/Alt.md', 'gelöscht');
    await phone.write('.mycel/workspace-mobile.json', '{}');
    await phone.write('Neu.md', 'neu');
    expect(await phone.run()).toMatchObject({ sent: 1, conflicts: [] });
    await desktop.run();
    expect(desktop.git('ls-files').split('\n')).toEqual(['Neu.md', 'Notiz.md']);
    expect(await phone.read('.trash/Alt.md')).toBe('gelöscht');
  });

  it('lässt zu große Dateien und fremde Repositorys aus und sagt es', async () => {
    const small = new Device(laptop.root, 'Laptop', { maxFileBytes: 20 });
    await laptop.write('Notiz.md', 'x');
    await laptop.write('Video.mp4', 'x'.repeat(21));
    await laptop.write('LFS.bin', 'x'.repeat(21));
    await laptop.write('.gitattributes', '*.bin filter=lfs\n');
    await mkdir(laptop.file('Projekt'));
    execFileSync('git', ['init', '--quiet', laptop.file('Projekt')]);
    await laptop.write('Projekt/a.txt', 'a');
    const first = await small.run();
    expect(first.skipped).toEqual(
      expect.arrayContaining([
        { path: 'Projekt', reason: 'repository' },
        { path: 'Video.mp4', reason: 'size' },
      ]),
    );
    expect(laptop.git('ls-files').split('\n')).toEqual(['.gitattributes', 'LFS.bin', 'Notiz.md']);
    expect((await small.run()).sent).toBe(0);
  });
});
