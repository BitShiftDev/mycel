import { SYNC_STATISTICS_DAYS, type SyncStatistics } from '@mycel/core';
import type { SyncHistoryEntry, SyncTotals } from './sync-history';

/** Eine Angabe mit ihrer Bezeichnung. */
export type Fact = readonly [label: string, value: string];

const number = new Intl.NumberFormat('de');
const decimal = new Intl.NumberFormat('de', { maximumFractionDigits: 1 });

function count(value: number, one: string, many: string): string {
  return `${number.format(value)} ${value === 1 ? one : many}`;
}

export const files = (value: number) => count(value, 'Datei', 'Dateien');

export function minutes(value: number): string {
  return `${value} Minuten`;
}

export function describeBytes(bytes: number): string {
  const units = ['Byte', 'kB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${(value < 10 ? decimal : number).format(value < 10 ? value : Math.round(value))} ${units[unit]}`;
}

/** „heute, 14:05“, „gestern, 09:30“, sonst mit Datum. */
export function describeMoment(time: number, now = new Date()): string {
  const date = new Date(time);
  const clock = date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const isDaysAgo = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toDateString() ===
    date.toDateString();
  if (isDaysAgo(0)) return `heute, ${clock}`;
  if (isDaysAgo(1)) return `gestern, ${clock}`;
  const day = date.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return `${day}, ${clock}`;
}

/** Ausgang eines Abgleichs in einer Zeile. */
export function describeEntry(entry: SyncHistoryEntry): string {
  const { sent, received, conflicts, error, isAutomatic } = entry;
  const parts = [
    ...(sent > 0 ? [`${files(sent)} hochgeladen`] : []),
    ...(received > 0 ? [`${files(received)} empfangen`] : []),
    ...(conflicts > 0 ? [count(conflicts, 'Konflikt', 'Konflikte')] : []),
  ];
  const result = error ?? (parts.length > 0 ? `${parts.join(', ')}.` : 'Keine Änderungen.');
  return isAutomatic ? `${result} Automatisch.` : result;
}

export function statisticFacts(statistics: SyncStatistics, totals: SyncTotals): Fact[] {
  const { runs, failures, sent, received, conflicts } = totals;
  return [
    ['Synchronisierte Dateien', `${files(statistics.files)}, ${describeBytes(statistics.bytes)}`],
    ['Frühere Fassungen', `${describeBytes(statistics.historyBytes)} auf diesem Rechner`],
    [
      'Abgleiche',
      number.format(runs) + (failures > 0 ? `, davon ${number.format(failures)} gescheitert` : ''),
    ],
    ['Hochgeladen', files(sent)],
    ['Empfangen', files(received)],
    ['Konflikte', number.format(conflicts)],
  ];
}

export function deviceFacts({ devices }: SyncStatistics, own: string): Fact[] {
  return devices.map(({ name, lastChange, recentChanges }) => [
    name === own ? `${name} (dieses Gerät)` : name,
    `Letzte Änderung ${describeMoment(lastChange)}` +
      (recentChanges > 0
        ? `, ${count(recentChanges, 'Mal', 'Mal')} in ${SYNC_STATISTICS_DAYS} Tagen gesichert`
        : ''),
  ]);
}

/** Ob sich eine Adresse im Browser öffnen lässt. */
export function isWebAddress(address: string): boolean {
  return /^https:\/\//i.test(address);
}
