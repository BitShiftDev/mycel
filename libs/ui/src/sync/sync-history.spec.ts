import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SYNC_HISTORY_KEY, SyncHistory, type SyncHistoryEntry } from './sync-history';
import { describeBytes, describeEntry, describeMoment } from './sync-statistics';
import { VaultStorage } from './vault-storage';

const DAY = 24 * 60 * 60_000;
const NOW = 20_000 * DAY + 1000;
const entry = (changes: Partial<SyncHistoryEntry> = {}): SyncHistoryEntry => ({
  time: NOW,
  isAutomatic: true,
  sent: 0,
  received: 0,
  conflicts: 0,
  ...changes,
});

describe('SyncHistory', () => {
  let history: SyncHistory;
  beforeEach(() => {
    localStorage.clear();
    history = new SyncHistory(new VaultStorage(localStorage, '/a'));
  });

  it('fasst wiederholte Abgleiche ohne Änderungen zusammen, zählt sie aber alle', () => {
    history.record(entry({ sent: 2 }));
    history.record(entry({ time: NOW + 1 }));
    history.record(entry({ time: NOW + 2 }));
    history.record(entry({ time: NOW + 3, error: 'Offline' }));
    expect(history.entries.map(({ time }) => time - NOW)).toEqual([3, 2, 0]);
    expect(history.totals(NOW)).toEqual({
      runs: 4,
      failures: 1,
      sent: 2,
      received: 0,
      conflicts: 0,
    });
  });

  it('zählt nur die letzten 30 Tage und nur den eigenen Vault', () => {
    history.record(entry({ time: NOW - 30 * DAY, sent: 5 }));
    history.record(entry({ time: NOW - 29 * DAY, sent: 3 }));
    new SyncHistory(new VaultStorage(localStorage, '/b')).record(entry({ sent: 9 }));
    expect(history.totals(NOW).sent).toBe(3);
  });

  it('übersteht kaputte Einträge und vollen Speicher', () => {
    localStorage.setItem(SYNC_HISTORY_KEY, '{"/a":{"entries":3}}');
    expect(history.entries).toEqual([]);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error('voll');
      },
    };
    const other = new SyncHistory(new VaultStorage(full as unknown as Storage, '/a'));
    expect(() => other.record(entry())).not.toThrow();
  });
});

describe('Texte der Statistik', () => {
  it('nennt Größe, Zeitpunkt und Ausgang', () => {
    expect([0, 999, 1500, 331_000_000].map(describeBytes)).toEqual([
      '0 Byte',
      '999 Byte',
      '1,5 kB',
      '331 MB',
    ]);
    const now = new Date(2026, 11, 1, 8);
    expect(describeMoment(new Date(2026, 11, 1, 7, 5).getTime(), now)).toBe('heute, 07:05');
    expect(describeMoment(new Date(2026, 10, 30, 23).getTime(), now)).toBe('gestern, 23:00');
    expect(describeMoment(new Date(2026, 10, 29, 23).getTime(), now)).toBe('29.11.2026, 23:00');
    expect(describeEntry(entry({ received: 1, conflicts: 1, isAutomatic: false }))).toBe(
      '1 Datei empfangen, 1 Konflikt.',
    );
    expect(describeEntry(entry())).toBe('Keine Änderungen. Automatisch.');
  });
});
