import { rm } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { GitSyncInfo } from './git-info';
import { day, desktop, laptop, server, start, useDevices, type Device } from './testing/devices';

const infoOf = ({ root, name }: Device) => new GitSyncInfo({ root, device: name });

describe('GitSyncInfo', { timeout: 60_000 }, () => {
  useDevices();

  it('nennt Ziel, Größe und Geräte', async () => {
    await start({ 'Notiz.md': 'eins', 'Ordner/Bild.png': new Uint8Array(1000) });
    await desktop.write('Notiz.md', 'zwei!');
    await desktop.run();
    await laptop.run();
    const info = infoOf(laptop);
    expect(await info.place()).toEqual({
      target: { address: server, branch: 'main' },
      device: 'Laptop',
    });
    const statistics = await info.statistics();
    expect(statistics).toMatchObject({ files: 2, bytes: 1005, pending: 0, skipped: [] });
    expect(statistics.historyBytes).toBeGreaterThan(0);
    expect(statistics.devices.map(({ name }) => name).sort()).toEqual(['Desktop', 'Laptop']);
    expect(statistics.devices.every(({ recentChanges }) => recentChanges === 1)).toBe(true);
    const later = new GitSyncInfo({
      root: laptop.root,
      device: 'Laptop',
      now: () => Date.now() + 31 * 24 * 60 * 60_000,
    });
    expect((await later.statistics()).devices[0]!.recentChanges).toBe(0);
  });

  it('zählt, was noch nicht hochgeladen ist, auch schon gesicherte Änderungen', async () => {
    const info = infoOf(laptop);
    expect(await info.statistics()).toMatchObject({ files: 0, pending: null, devices: [] });
    await start({ 'a.md': 'a', 'b.md': 'b', 'c.md': 'c' });
    expect((await info.statistics()).pending).toBe(0);
    await laptop.write('a.md', 'neu');
    await laptop.write('.mycel/workspace.json', '{}');
    await rm(laptop.file('b.md'));
    await laptop.write('Neu/d.md', 'd');
    expect((await info.statistics()).pending).toBe(3);
    // Gesichert, aber der Server war nicht erreichbar.
    laptop.git('add', '-A');
    laptop.git('-c', 'user.name=x', '-c', 'user.email=x@example.org', 'commit', '-qm', 'x');
    expect((await info.statistics()).pending).toBe(3);
    await laptop.run();
    expect((await info.statistics()).pending).toBe(0);
  });

  it('benennt das Gerät um; der Name steht in Konfliktkopien', async () => {
    await start({ 'Notiz.md': 'Alt' });
    const info = infoOf(laptop);
    expect(await info.setDevice('  Mein\nBüro ')).toBe('Mein Büro');
    await laptop.write('Notiz.md', 'Vom Laptop');
    await desktop.write('Notiz.md', 'Vom Desktop');
    await laptop.run();
    expect((await desktop.run()).conflicts[0]?.copy).toBe(`Notiz (Konflikt, Mein Büro, ${day}).md`);
    expect(await info.setDevice(' ')).toBe('Laptop');
    expect(await info.setDevice('')).toBe('Laptop');
    expect((await info.place()).device).toBe('Laptop');
  });
});
