import { normalizePath, type VaultChange } from '@mycel/core';
import type { VaultWatch, WatchVaultOptions } from '@mycel/host';
import path from 'node:path';

/** Was die Beobachtung vom Gerät braucht. */
export interface FolderSource {
  /** Zeilen aus `Disk.scan`: Art, Änderungszeit, Größe, Pfad; `folder` ab dem Stamm, `''` ist er selbst. */
  scan(root: string, folder: string, recursive: boolean): Promise<string>;
  /** Meldet ab jetzt Änderungen direkt in diesen Ordnern (volle Pfade), bis zum nächsten `clear`. */
  watch(folders: readonly string[]): Promise<void>;
  clear(): Promise<void>;
}

/** Ein beobachteter Vault, dem `main.ts` Meldungen des Systems weiterreicht. */
export interface FolderWatch extends VaultWatch {
  /** In diesen Ordnern hat sich etwas geändert. */
  changed(folders: readonly string[]): Promise<void>;
  /** Vergleicht alles; fürs Zurückkehren in die App, denn im Hintergrund entgehen ihr Meldungen. */
  refresh(): Promise<void>;
}

interface Entry {
  readonly isFolder: boolean;
  /** Änderungszeit und Größe einer Datei; bei Ordnern leer, ihre Zeit ändert sich mit dem Inhalt. */
  readonly state: string;
}

function parse(lines: string): Map<string, Entry> {
  const entries = new Map<string, Entry>();
  for (const line of lines.split('\n')) {
    const [kind, time, size, ...name] = line.split('\t');
    if (name.length === 0) continue;
    const isFolder = kind === 'd';
    entries.set(name.join('\t'), { isFolder, state: isFolder ? '' : `${time} ${size}` });
  }
  return entries;
}

const parentOf = (entry: string): string => entry.slice(0, Math.max(0, entry.lastIndexOf('/')));

/**
 * Beobachtet einen Vault. Android nennt nur, in welchem Ordner etwas geschah; was, ergibt der
 * Vergleich mit dem letzten Stand.
 */
export async function watchFolder(
  source: FolderSource,
  root: string,
  { onChanges, onError }: Pick<WatchVaultOptions, 'onChanges' | 'onError'>,
): Promise<FolderWatch> {
  let known = parse(await source.scan(root, '', true));
  let isClosed = false;
  let queue: Promise<void> = Promise.resolve();
  const absolute = (folder: string) => (folder === '' ? root : path.join(root, folder));

  const follow = (entries: ReadonlyMap<string, Entry>, extra: readonly string[] = []) =>
    source.watch([
      ...extra,
      ...[...entries].filter(([, { isFolder }]) => isFolder).map(([name]) => absolute(name)),
    ]);
  await follow(known, [root]);

  /** Übernimmt den neuen Stand der Einträge, für die `isInScope` gilt, und meldet den Unterschied. */
  async function compare(
    found: ReadonlyMap<string, Entry>,
    isInScope: (entry: string) => boolean,
  ): Promise<void> {
    const changes: VaultChange[] = [];
    const next = new Map(known);
    for (const [name, before] of known) {
      const now = found.get(name);
      if (!isInScope(name) || (now && now.isFolder === before.isFolder)) continue;
      const inside = before.isFolder
        ? [...known.keys()].filter((other) => other.startsWith(`${name}/`)).reverse()
        : [];
      for (const gone of [...inside, name]) {
        if (next.delete(gone)) changes.push({ type: 'delete', path: normalizePath(gone) });
      }
    }
    const added = new Map<string, Entry>();
    for (const [name, now] of found) {
      const before = next.get(name);
      next.set(name, now);
      if (!before) {
        added.set(name, now);
        changes.push({ type: 'create', path: normalizePath(name) });
      } else if (before.state !== now.state) {
        changes.push({ type: 'update', path: normalizePath(name) });
      }
    }
    if (isClosed) return;
    known = next;
    if ([...added.values()].some(({ isFolder }) => isFolder)) await follow(added);
    if (changes.length > 0) onChanges(changes);
  }

  async function look(folder: string): Promise<void> {
    const found = parse(await source.scan(root, folder, false));
    for (const [name, { isFolder }] of [...found]) {
      if (!isFolder || known.has(name)) continue;
      // Ein neuer Ordner kann schon Inhalt haben, etwa nach dem Verschieben.
      for (const [inner, entry] of parse(await source.scan(root, name, true))) {
        found.set(inner, entry);
      }
    }
    await compare(found, (name) => parentOf(name) === folder);
  }

  const enqueue = (task: () => Promise<void>): Promise<void> => {
    queue = queue.then(async () => {
      if (isClosed) return;
      await task().catch((error: unknown) =>
        onError?.(error instanceof Error ? error : new Error(String(error))),
      );
    });
    return queue;
  };

  return {
    changed: (folders) =>
      enqueue(async () => {
        for (const folder of new Set(folders)) {
          const relative = path.relative(root, folder);
          if (relative.startsWith('..')) continue;
          // Ein gelöschter Ordner meldet sich selbst zuletzt; sein Verschwinden sieht der darüber.
          if (relative !== '' && !known.has(relative)) continue;
          await look(relative).catch((error: unknown) => {
            if ((error as { code?: unknown }).code !== 'ENOENT' || relative === '') throw error;
          });
        }
      }),
    refresh: () =>
      enqueue(async () => compare(parse(await source.scan(root, '', true)), () => true)),
    async close() {
      isClosed = true;
      await source.clear();
    },
  };
}
