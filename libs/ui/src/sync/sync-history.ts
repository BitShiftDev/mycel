import { SYNC_STATISTICS_DAYS } from '@mycel/core';
import type { VaultStorage } from './vault-storage';

/** Schlüssel in `localStorage`: Vault-Ordner → {@link StoredHistory}. */
export const SYNC_HISTORY_KEY = 'mycel.syncHistory';

const MAX_ENTRIES = 30;
const DAY_MS = 24 * 60 * 60_000;

/** Ein Abgleich dieses Rechners und was daraus wurde. */
export interface SyncHistoryEntry {
  readonly time: number;
  readonly isAutomatic: boolean;
  readonly sent: number;
  readonly received: number;
  readonly conflicts: number;
  /** Warum er gescheitert ist. */
  readonly error?: string;
}

export interface SyncTotals {
  readonly runs: number;
  readonly failures: number;
  readonly sent: number;
  readonly received: number;
  readonly conflicts: number;
}

interface StoredHistory {
  /** Der neueste zuerst. */
  readonly entries: readonly SyncHistoryEntry[];
  /** Summen je Tag, als Nummer des Tages seit 1970. */
  readonly days: Readonly<Record<string, SyncTotals>>;
}

const NO_TOTALS: SyncTotals = { runs: 0, failures: 0, sent: 0, received: 0, conflicts: 0 };

function add(a: SyncTotals, b: SyncTotals): SyncTotals {
  return {
    runs: a.runs + b.runs,
    failures: a.failures + b.failures,
    sent: a.sent + b.sent,
    received: a.received + b.received,
    conflicts: a.conflicts + b.conflicts,
  };
}

/** Ob ein Abgleich nichts bewegt hat und der vorige genauso ausging. */
function isRepetition(entry: SyncHistoryEntry, previous: SyncHistoryEntry | undefined): boolean {
  const isQuiet = ({ sent, received, conflicts }: SyncHistoryEntry) =>
    sent + received + conflicts === 0;
  return (
    previous !== undefined &&
    isQuiet(entry) &&
    isQuiet(previous) &&
    entry.error === previous.error &&
    entry.isAutomatic === previous.isAutomatic
  );
}

/**
 * Verlauf der Abgleiche dieses Rechners. Gleich ausgegangene Abgleiche ohne Änderungen stehen nur
 * einmal darin, sonst verdrängte der automatische Sync alles, was man nachlesen will.
 */
export class SyncHistory {
  constructor(private readonly storage: VaultStorage) {}

  get entries(): readonly SyncHistoryEntry[] {
    return this.read().entries;
  }

  record(entry: SyncHistoryEntry): void {
    const { entries, days } = this.read();
    const today = Math.floor(entry.time / DAY_MS);
    const kept = Object.entries(days).filter(([day]) => Number(day) > today - SYNC_STATISTICS_DAYS);
    const totals: SyncTotals = {
      runs: 1,
      failures: entry.error === undefined ? 0 : 1,
      sent: entry.sent,
      received: entry.received,
      conflicts: entry.conflicts,
    };
    const history: StoredHistory = {
      entries: [entry, ...entries.slice(isRepetition(entry, entries[0]) ? 1 : 0)].slice(
        0,
        MAX_ENTRIES,
      ),
      days: { ...Object.fromEntries(kept), [today]: add(days[today] ?? NO_TOTALS, totals) },
    };
    try {
      this.storage.write(SYNC_HISTORY_KEY, history);
    } catch (error) {
      // Ein voller Speicher darf keinen gelungenen Abgleich scheitern lassen.
      console.warn('Verlauf des Syncs nicht gespeichert:', error);
    }
  }

  /** Summen der letzten {@link SYNC_STATISTICS_DAYS} Tage. */
  totals(now = Date.now()): SyncTotals {
    const first = Math.floor(now / DAY_MS) - SYNC_STATISTICS_DAYS;
    return Object.entries(this.read().days)
      .filter(([day]) => Number(day) > first)
      .reduce((sum, [, totals]) => add(sum, totals), NO_TOTALS);
  }

  private read(): StoredHistory {
    const stored = this.storage.read(SYNC_HISTORY_KEY) as Partial<StoredHistory> | undefined;
    return {
      entries: Array.isArray(stored?.entries) ? stored.entries : [],
      days: stored?.days ?? {},
    };
  }
}
