import type { SyncConflict, SyncReport, SyncSkipped } from '@mycel/core';

const files = (count: number) => (count === 1 ? '1 Datei' : `${count} Dateien`);

/** Dateiname ohne Ordner und ohne `.md`, wie ihn die Oberfläche sonst auch zeigt. */
export function titleOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
}

/** Höchstens drei Namen, dann nur noch die Anzahl. */
function names(paths: readonly string[]): string {
  const shown = paths.slice(0, 3).map((path) => `„${titleOf(path)}“`);
  const rest = paths.length - shown.length;
  return shown.join(', ') + (rest > 0 ? ` und ${rest} weitere` : '');
}

/** Ein Satz zum Ergebnis eines Abgleichs. */
export function describeReport({ sent, received }: SyncReport): string {
  if (sent === 0 && received === 0) return 'Alles ist auf dem neuesten Stand.';
  const parts = [
    ...(sent > 0 ? [`${files(sent)} hochgeladen`] : []),
    ...(received > 0 ? [`${files(received)} empfangen`] : []),
  ];
  return `Synchronisiert: ${parts.join(', ')}.`;
}

export function describeConflicts(conflicts: readonly SyncConflict[]): string {
  const [first] = conflicts;
  if (first && conflicts.length === 1) {
    return (
      `„${titleOf(first.path)}“ wurde auch auf einem anderen Gerät geändert, und beides passt nicht ` +
      `zusammen. Deine Fassung bleibt, die andere liegt daneben als „${titleOf(first.copy)}“.`
    );
  }
  return (
    `${conflicts.length} Dateien wurden auch auf einem anderen Gerät geändert, und beides passt ` +
    `nicht zusammen: ${names(conflicts.map(({ path }) => path))}. Deine Fassungen bleiben, die ` +
    'anderen liegen mit „(Konflikt, …)“ im Namen daneben.'
  );
}

export function describeKept(paths: readonly string[]): string {
  return (
    `Auf einem Gerät gelöscht, auf dem anderen geändert: ${names(paths)}. Damit nichts verloren ` +
    'geht, bleibt die geänderte Fassung.'
  );
}

export function describeSkipped(skipped: readonly SyncSkipped[]): string {
  const of = (reason: SyncSkipped['reason']) =>
    skipped.filter((entry) => entry.reason === reason).map(({ path }) => path);
  const [large, repositories] = [of('size'), of('repository')];
  return [
    ...(large.length > 0 ? [`Zu groß zum Hochladen (über 100 MB): ${names(large)}.`] : []),
    ...(repositories.length > 0
      ? [`Eigene Git-Repositorys im Vault überträgt Mycel nicht: ${names(repositories)}.`]
      : []),
  ].join(' ');
}
