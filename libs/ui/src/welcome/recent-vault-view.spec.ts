import { describe, expect, it } from 'vitest';
import {
  describeOpened,
  describeRecentVault,
  pendingVault,
  shortenPath,
  VAULT_TINT_COUNT,
  vaultInitial,
  vaultTint,
} from './recent-vault-view';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 19, 12);

describe('vaultInitial', () => {
  it('takes the first letter in capitals', () => {
    expect(vaultInitial('pilzzucht')).toBe('P');
    expect(vaultInitial('  änderungen')).toBe('Ä');
    expect(vaultInitial('2026 Archiv')).toBe('2');
  });

  it('skips punctuation in front of the name and falls back to its first character', () => {
    expect(vaultInitial('.privat')).toBe('P');
    expect(vaultInitial('___')).toBe('_');
    expect(vaultInitial('')).toBe('?');
  });

  it('keeps an emoji whole', () => {
    expect(vaultInitial('🍄 Pilze')).toBe('P');
    expect(vaultInitial('🍄🍄')).toBe('🍄');
  });
});

describe('vaultTint', () => {
  it('always gives the same tone for the same name, within range', () => {
    for (const name of ['a', 'Pilzzucht', 'Studium', 'Ärger', '🍄', '']) {
      const tint = vaultTint(name);
      expect(tint).toBe(vaultTint(name));
      expect(tint).toBeGreaterThanOrEqual(1);
      expect(tint).toBeLessThanOrEqual(VAULT_TINT_COUNT);
    }
  });

  it('uses more than one tone', () => {
    const tints = new Set(
      ['Pilzzucht', 'Studium', 'Archiv', 'Arbeit', 'Privat', 'Notizen'].map(vaultTint),
    );
    expect(tints.size).toBeGreaterThan(2);
  });
});

describe('shortenPath', () => {
  it('replaces the home folder with a tilde, only when it is known', () => {
    expect(shortenPath('/home/timo/Notizen', '/home/timo')).toBe('~/Notizen');
    expect(shortenPath('/home/timo', '/home/timo/')).toBe('~');
    expect(shortenPath('/home/timo/Notizen', '')).toBe('/home/timo/Notizen');
  });

  it('does not take a folder that only starts like the home folder', () => {
    expect(shortenPath('/home/timothy/Notizen', '/home/timo')).toBe('/home/timothy/Notizen');
  });

  it('cuts the middle of a long path and keeps the last folders', () => {
    const path = '/mnt/daten/archiv/projekte/2026/notizen/pilzzucht';
    const short = shortenPath(path, '', 30);
    expect(short.length).toBeLessThanOrEqual(30);
    expect(short.startsWith('/…/')).toBe(true);
    expect(short.endsWith('/pilzzucht')).toBe(true);
  });

  it('keeps the tilde in front of a shortened path', () => {
    const short = shortenPath('/home/timo/a/b/c/d/e/f/g/Pilzzucht', '/home/timo', 24);
    expect(short.startsWith('~/…/')).toBe(true);
    expect(short.endsWith('/Pilzzucht')).toBe(true);
  });

  it('handles Windows paths with backslashes', () => {
    expect(shortenPath('C:\\Users\\Timo\\Notizen', 'C:\\Users\\Timo')).toBe('~\\Notizen');
    const short = shortenPath('C:\\Users\\Timo\\Dokumente\\Archiv\\Pilzzucht', '', 30);
    expect(short).toBe('C:\\…\\Archiv\\Pilzzucht');
  });

  it('leaves short paths alone and never drops the vault folder', () => {
    expect(shortenPath('/vaults/a', '')).toBe('/vaults/a');
    expect(shortenPath('/ein/sehr-langer-ordnername-der-nicht-passt', '', 10)).toBe(
      '/…/sehr-langer-ordnername-der-nicht-passt',
    );
  });
});

describe('describeOpened', () => {
  it('says just now for the first minute and for a clock that is behind', () => {
    expect(describeOpened(NOW - 30_000, NOW)).toBe('gerade eben');
    expect(describeOpened(NOW + HOUR, NOW)).toBe('gerade eben');
  });

  it('counts minutes, hours and days', () => {
    expect(describeOpened(NOW - 5 * MINUTE, NOW)).toBe('vor 5 Minuten');
    expect(describeOpened(NOW - 3 * HOUR, NOW)).toBe('vor 3 Stunden');
    expect(describeOpened(NOW - DAY, NOW)).toBe('gestern');
    expect(describeOpened(NOW - 2 * DAY, NOW)).toBe('vorgestern');
    expect(describeOpened(NOW - 4 * DAY, NOW)).toBe('vor 4 Tagen');
  });

  it('switches to weeks, months and years', () => {
    expect(describeOpened(NOW - 7 * DAY, NOW)).toBe('letzte Woche');
    expect(describeOpened(NOW - 21 * DAY, NOW)).toBe('vor 3 Wochen');
    expect(describeOpened(NOW - 60 * DAY, NOW)).toBe('vor 2 Monaten');
    expect(describeOpened(NOW - 800 * DAY, NOW)).toBe('vor 2 Jahren');
  });
});

describe('describeRecentVault', () => {
  it('collects everything the list shows', () => {
    const view = describeRecentVault(
      { path: '/home/timo/Notizen/Pilzzucht', name: 'Pilzzucht', openedAt: NOW - 2 * DAY },
      { now: NOW, home: '/home/timo' },
    );

    expect(view).toMatchObject({
      path: '/home/timo/Notizen/Pilzzucht',
      name: 'Pilzzucht',
      initial: 'P',
      shortPath: '~/Notizen/Pilzzucht',
      opened: 'vorgestern',
    });
    expect(view.tint).toBe(vaultTint('Pilzzucht'));
    expect(view.openedExact).toContain('2026');
  });

  it('marks only an entry that is known to be gone as missing', () => {
    const context = { now: NOW, home: '' };
    const base = { path: '/v/a', name: 'a', openedAt: NOW };

    expect(describeRecentVault({ ...base, exists: false }, context).missing).toBe(true);
    expect(describeRecentVault({ ...base, exists: true }, context).missing).toBe(false);
    // Ohne Befund (Zeitgrenze, ältere Antwort) gilt der Ordner als da.
    expect(describeRecentVault(base, context).missing).toBe(false);
  });
});

describe('pendingVault', () => {
  it('takes the name from the last part of the path, on either kind of separator', () => {
    expect(pendingVault('/home/timo/Notizen/Pilzzucht', NOW)).toEqual({
      path: '/home/timo/Notizen/Pilzzucht',
      name: 'Pilzzucht',
      openedAt: NOW,
    });
    expect(pendingVault('C:\\Users\\timo\\Vault\\', NOW).name).toBe('Vault');
    expect(pendingVault('/', NOW).name).toBe('/');
  });
});
