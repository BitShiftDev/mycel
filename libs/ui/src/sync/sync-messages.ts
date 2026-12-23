import { t } from '@mycel/i18n';
import type { SyncConflict, SyncReport, SyncSkipped } from '@mycel/core';

/** Dateiname ohne Ordner und ohne `.md`, wie ihn die Oberfläche sonst auch zeigt. */
export function titleOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
}

/** Höchstens drei Namen, dann nur noch die Anzahl. */
function listNames(paths: readonly string[]): string {
  const names = paths
    .slice(0, 3)
    .map((path) => t('common.quoted', { name: titleOf(path) }))
    .join(', ');
  return paths.length > 3 ? t('sync.andMore', { names, count: paths.length - 3 }) : names;
}

/** Ein Satz zum Ergebnis eines Abgleichs. */
export function describeReport({ sent, received }: SyncReport): string {
  if (sent === 0 && received === 0) return t('sync.upToDate');
  const parts = [
    ...(sent > 0 ? [t('sync.uploaded', { count: sent })] : []),
    ...(received > 0 ? [t('sync.received', { count: received })] : []),
  ];
  return t('sync.result', { parts: parts.join(', ') });
}

export function describeConflicts(conflicts: readonly SyncConflict[]): string {
  const [first] = conflicts;
  if (first && conflicts.length === 1) {
    return t('sync.conflict', { name: titleOf(first.path), copy: titleOf(first.copy) });
  }
  return t('sync.conflicts', {
    count: conflicts.length,
    names: listNames(conflicts.map(({ path }) => path)),
  });
}

export function describeKept(paths: readonly string[]): string {
  return t('sync.kept', { names: listNames(paths) });
}

export function describeSkipped(skipped: readonly SyncSkipped[]): string {
  const of = (reason: SyncSkipped['reason']) =>
    skipped.filter((entry) => entry.reason === reason).map(({ path }) => path);
  const [large, repositories] = [of('size'), of('repository')];
  return [
    ...(large.length > 0 ? [t('sync.tooLarge', { names: listNames(large) })] : []),
    ...(repositories.length > 0
      ? [t('sync.ownRepositories', { names: listNames(repositories) })]
      : []),
  ].join(' ');
}
