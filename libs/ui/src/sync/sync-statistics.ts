import { formatDate, formatNumber, formatTime, t } from '@mycel/i18n';
import { SYNC_STATISTICS_DAYS, type SyncStatistics } from '@mycel/core';
import type { SyncHistoryEntry, SyncTotals } from './sync-history';

/** Eine Angabe mit ihrer Bezeichnung. */
export type Fact = readonly [label: string, value: string];

export function describeBytes(bytes: number): string {
  if (bytes < 1000) return t('syncSettings.bytes', { count: bytes });
  const units = ['kB', 'MB', 'GB'];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${formatNumber(value, { maximumFractionDigits: value < 10 ? 1 : 0 })} ${units[unit]}`;
}

/** „heute, 14:05“, „gestern, 09:30“, sonst mit Datum. */
export function describeMoment(time: number, now = new Date()): string {
  const date = new Date(time);
  const clock = formatTime(date);
  const isDaysAgo = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toDateString() ===
    date.toDateString();
  if (isDaysAgo(0)) return t('syncSettings.todayAt', { time: clock });
  if (isDaysAgo(1)) return t('syncSettings.yesterdayAt', { time: clock });
  return `${formatDate(date, { dateStyle: 'medium' })}, ${clock}`;
}

/** Ausgang eines Abgleichs in einer Zeile. */
export function describeEntry(entry: SyncHistoryEntry): string {
  const { sent, received, conflicts, error, isAutomatic } = entry;
  const parts = [
    ...(sent > 0 ? [t('sync.uploaded', { count: sent })] : []),
    ...(received > 0 ? [t('sync.received', { count: received })] : []),
    ...(conflicts > 0 ? [t('syncSettings.conflicts', { count: conflicts })] : []),
  ];
  const result = error ?? (parts.length > 0 ? `${parts.join(', ')}.` : t('syncSettings.noChanges'));
  return isAutomatic ? t('syncSettings.wasAutomatic', { result }) : result;
}

export function statisticFacts(statistics: SyncStatistics, totals: SyncTotals): Fact[] {
  const { runs, failures, sent, received, conflicts } = totals;
  const files = (count: number) => t('syncSettings.files', { count });
  return [
    [
      t('syncSettings.syncedFiles'),
      `${files(statistics.files)}, ${describeBytes(statistics.bytes)}`,
    ],
    [
      t('syncSettings.earlierVersions'),
      t('syncSettings.onThisComputer', { size: describeBytes(statistics.historyBytes) }),
    ],
    [
      t('syncSettings.runs'),
      failures > 0
        ? t('syncSettings.runsWithFailures', {
            runs: formatNumber(runs),
            failures: formatNumber(failures),
          })
        : formatNumber(runs),
    ],
    [t('syncSettings.uploaded'), files(sent)],
    [t('syncSettings.received'), files(received)],
    [t('syncSettings.conflictCount'), formatNumber(conflicts)],
  ];
}

export function deviceFacts({ devices }: SyncStatistics, own: string): Fact[] {
  return devices.map(({ name, lastChange, recentChanges }) => {
    const moment = describeMoment(lastChange);
    return [
      name === own ? t('syncSettings.thisDevice', { name }) : name,
      recentChanges > 0
        ? t('syncSettings.lastChangeAndCount', {
            moment,
            count: recentChanges,
            days: SYNC_STATISTICS_DAYS,
          })
        : t('syncSettings.lastChange', { moment }),
    ];
  });
}

/** Ob sich eine Adresse im Browser öffnen lässt. */
export function isWebAddress(address: string): boolean {
  return /^https:\/\//i.test(address);
}
