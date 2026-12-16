import { describe, expect, it } from 'vitest';
import { redactPrivate } from './redact';

describe('redactPrivate', () => {
  const folders = [
    { path: '/home/anna/Notizen/Privat', replacement: '<Vault>' },
    { path: '/home/anna', replacement: '~' },
  ];

  it('replaces the vault before the home folder, with either separator and in URLs', () => {
    expect(
      redactPrivate(
        'ENOENT: /home/anna/Notizen/Privat/x and C:\\home\\anna\\y and file:///home/anna/Notizen/Privat/z',
        { folders },
      ),
    ).not.toMatch(/anna|Notizen|Privat/);
    expect(redactPrivate('open /home/anna/Notizen/Privat', { folders })).toBe('open <Vault>');
    expect(redactPrivate('at /home/anna/.config/Mycel/x.log', { folders })).toBe('at ~/…/x.log');
  });

  it('removes paths, file names, names without extension and folders of the vault', () => {
    const files = ['Tagebuch/2026-12-16.md', 'Projekte/Geheimplan.canvas', 'Rezepte/Brot.md'];
    const text = redactPrivate(
      'Konnte „Tagebuch/2026-12-16.md“ nicht speichern; Link [[Geheimplan]] in Brot.md, Ordner Rezepte',
      { files },
    );
    expect(text).toBe(
      'Konnte „<Datei>.md“ nicht speichern; Link [[<Name>]] in <Datei>.md, Ordner <Ordner>',
    );
  });

  it('keeps words that only contain a note name, and very short names', () => {
    expect(redactPrivate('Brotkrumen und ab', { files: ['Brot.md', 'ab.md'] })).toBe(
      'Brotkrumen und ab',
    );
  });

  it('shortens the folders of other absolute paths but keeps the last part', () => {
    expect(redactPrivate('EACCES: /mnt/daten/fremd/datei.json')).toBe('EACCES: /…/datei.json');
    expect(redactPrivate('D:\\Dokumente\\Kunde\\config.json fehlt')).toBe(
      'D:\\…\\config.json fehlt',
    );
  });

  it('keeps stack frames, URLs and technical file names readable', () => {
    const frame = 'at load (file:///opt/Mycel/resources/app.asar/main.js:12:3)';
    expect(redactPrivate(frame)).toBe(frame);
    expect(redactPrivate('https://github.com/owner/repo/releases')).toBe(
      'https://github.com/owner/repo/releases',
    );
    expect(redactPrivate('plugins/kanban/manifest.json und data.json')).toBe(
      'plugins/kanban/manifest.json und data.json',
    );
  });

  it('replaces names of notes, images and documents that are not in the vault list', () => {
    expect(redactPrivate('Bild Urlaub_2025.JPG und Vertrag.pdf fehlen')).toBe(
      'Bild <Datei>.JPG und <Datei>.pdf fehlen',
    );
  });
});
