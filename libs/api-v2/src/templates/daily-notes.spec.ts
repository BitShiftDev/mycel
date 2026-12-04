import moment from 'moment';
import { describe, expect, it, vi } from 'vitest';
import { MemoryVaultAdapter, Vault } from '@mycel/core';
import {
  adjacentDailyNote,
  createDailyNote,
  dailyNoteDate,
  dailyNotePath,
  dailyNoteSettingsFromJson,
  dailyNoteText,
  DEFAULT_DAILY_NOTE_FORMAT,
  getDailyNote,
} from './daily-notes';

const day = (text: string) => moment(text, 'YYYY-MM-DD');

describe('dailyNoteSettingsFromJson', () => {
  it('reads daily-notes.json and falls back to defaults', () => {
    expect(dailyNoteSettingsFromJson({})).toEqual({
      format: DEFAULT_DAILY_NOTE_FORMAT,
      folder: '',
      template: '',
      autorun: false,
    });
    expect(
      dailyNoteSettingsFromJson({
        format: ' DD.MM.YYYY ',
        folder: '/Journal/',
        template: 'Vorlagen/Tag',
        autorun: true,
      }),
    ).toEqual({ format: 'DD.MM.YYYY', folder: 'Journal', template: 'Vorlagen/Tag', autorun: true });
    expect(dailyNoteSettingsFromJson({ format: 3, folder: null, autorun: 'ja' }).autorun).toBe(
      false,
    );
  });
});

describe('dailyNotePath and dailyNoteDate', () => {
  const settings = dailyNoteSettingsFromJson({ folder: 'Journal', format: 'YYYY/MM/YYYY-MM-DD' });

  it('builds the path from folder and format, with subfolders from the format', () => {
    expect(dailyNotePath(settings, day('2026-12-04'))).toBe('Journal/2026/12/2026-12-04.md');
    expect(dailyNotePath(dailyNoteSettingsFromJson({}), day('2026-01-02'))).toBe('2026-01-02.md');
  });

  it('recognises only files that match the format exactly', () => {
    expect(dailyNoteDate(settings, 'Journal/2026/12/2026-12-04.md')?.format('YYYY-MM-DD')).toBe(
      '2026-12-04',
    );
    expect(dailyNoteDate(settings, 'Journal/2026/12/Notizen.md')).toBeNull();
    expect(dailyNoteDate(settings, 'Andere/2026/12/2026-12-04.md')).toBeNull();
    expect(dailyNoteDate(settings, 'Journal/2026/12/2026-12-04.canvas')).toBeNull();
    expect(dailyNoteDate(dailyNoteSettingsFromJson({}), '2026-02-30.md')).toBeNull();
  });
});

describe('adjacentDailyNote', () => {
  const settings = dailyNoteSettingsFromJson({ folder: 'J' });
  const paths = ['J/2026-12-01.md', 'J/2026-11-20.md', 'J/2026-12-09.md', 'J/Liste.md', 'x.md'];

  it('skips gaps in both directions', () => {
    expect(adjacentDailyNote(settings, paths, day('2026-12-04'), -1)).toBe('J/2026-12-01.md');
    expect(adjacentDailyNote(settings, paths, day('2026-12-04'), 1)).toBe('J/2026-12-09.md');
    expect(adjacentDailyNote(settings, paths, day('2026-12-01'), -1)).toBe('J/2026-11-20.md');
  });

  it('returns null at the ends', () => {
    expect(adjacentDailyNote(settings, paths, day('2026-11-20'), -1)).toBeNull();
    expect(adjacentDailyNote(settings, paths, day('2026-12-09'), 1)).toBeNull();
  });
});

describe('creating daily notes', () => {
  const now = moment('2026-12-04 08:30', 'YYYY-MM-DD HH:mm');

  it('expands the template with the day of the note and the current time', () => {
    const settings = dailyNoteSettingsFromJson({ format: 'YYYY/DD.MM.YYYY' });
    expect(
      dailyNoteText(
        '# {{title}}\n{{date}} {{time}} {{date:dddd}} {{yesterday}}',
        settings,
        day('2026-12-07'),
        now,
      ),
    ).toBe('# 07.12.2026\n2026/07.12.2026 08:30 Monday 2026/06.12.2026');
  });

  it('creates the note with folders from the template and finds it afterwards', async () => {
    const vault = new Vault(
      new MemoryVaultAdapter({ 'Vorlagen/Tag.md': '---\ntyp: Tag\n---\n# {{date:DD.MM.}}' }),
    );
    await vault.load();
    const settings = dailyNoteSettingsFromJson({ folder: 'Journal', template: 'Vorlagen/Tag' });
    expect(getDailyNote(vault, settings, day('2026-12-04'))).toBeNull();
    const file = await createDailyNote(vault, settings, day('2026-12-04'), now);
    expect(file.path).toBe('Journal/2026-12-04.md');
    expect(await vault.read(file)).toBe('---\ntyp: Tag\n---\n# 04.12.');
    expect(getDailyNote(vault, settings, day('2026-12-04'))).toBe(file);
  });

  it('creates an empty note when the template is missing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const vault = new Vault(new MemoryVaultAdapter({}));
    await vault.load();
    const settings = dailyNoteSettingsFromJson({ template: 'Fehlt' });
    const file = await createDailyNote(vault, settings, day('2026-12-04'), now);
    expect(await vault.read(file)).toBe('');
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
