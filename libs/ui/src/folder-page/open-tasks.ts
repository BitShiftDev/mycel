import type { MetadataCache, VaultFile } from '@mycel/core';

/** Eine offene Aufgabe (`- [ ]`) in einer Notiz des Ordners. */
export interface OpenTask {
  readonly file: VaultFile;
  readonly text: string;
  /** Bereich des Listenpunkts in der Notiz. */
  readonly from: number;
  readonly to: number;
}

export type TaskPlace = Omit<OpenTask, 'text'>;

/** Wo im Index offene Aufgaben stehen, ohne die Notizen zu lesen. */
export function openTaskPlaces(
  files: readonly VaultFile[],
  metadataCache: MetadataCache,
): TaskPlace[] {
  return files.flatMap((file) =>
    (metadataCache.getFileCache(file)?.listItems ?? [])
      .filter((item) => item.task === ' ')
      .map(({ position }) => ({ file, from: position.start.offset, to: position.end.offset })),
  );
}

/** Die ersten Aufgaben, je Notiz nur wenige: Eine lange Checkliste verdeckte sonst alle anderen. */
export function firstTasks(
  places: readonly TaskPlace[],
  { total, perNote }: { readonly total: number; readonly perNote: number },
): TaskPlace[] {
  const counts = new Map<VaultFile, number>();
  return places
    .filter(({ file }) => {
      const count = (counts.get(file) ?? 0) + 1;
      counts.set(file, count);
      return count <= perNote;
    })
    .slice(0, total);
}

/** Der Text eines Listenpunkts ohne Kästchen und Auszeichnung, nur die erste Zeile. */
export function taskText(source: string): string {
  const [line = ''] = source.split('\n');
  return line
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+\[.\]\s*/, '')
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|==|~~|`/g, '')
    .replace(/\s+\^[\w-]+\s*$/, '')
    .trim();
}
