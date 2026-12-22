import { normalizePath, type VaultChange } from '@mycel/core';
import watcher from '@parcel/watcher';
import path from 'node:path';
import { isTemporaryName } from './atomic-write';

/**
 * Ordner, deren Änderungen niemanden im Vault interessieren. `.obsidian/` bleibt sichtbar, weil
 * Plugin-Ordner und Konfiguration sich auch von außen ändern können.
 */
const IGNORED = ['.git', 'node_modules'];

export interface VaultWatch {
  close(): Promise<void>;
}

export interface WatchVaultOptions {
  /** Wird mit jeder Ladung Änderungen gerufen, die der Watcher gesammelt hat. */
  readonly onChanges: (changes: VaultChange[]) => void;
  /** Fehler des Watchers, etwa wenn der Vault-Ordner verschwindet. */
  readonly onError?: (error: Error) => void;
}

/**
 * Beobachtet einen Vault-Ordner mit `@parcel/watcher` (Bauplan 5 und 8): schnell auch bei großen
 * Vaults, weil es die nativen Schnittstellen des Systems nutzt und Ereignisse bündelt.
 */
export async function watchVault(root: string, options: WatchVaultOptions): Promise<VaultWatch> {
  const absoluteRoot = path.resolve(root);
  const subscription = await watcher.subscribe(
    absoluteRoot,
    (error, events) => {
      if (error) {
        options.onError?.(error);
        return;
      }
      const changes = toVaultChanges(absoluteRoot, events);
      if (changes.length > 0) options.onChanges(changes);
    },
    { ignore: IGNORED },
  );
  return { close: () => subscription.unsubscribe() };
}

/** Übersetzt Watcher-Ereignisse in vault-relative Änderungen; Doppelte fallen weg. */
export function toVaultChanges(root: string, events: readonly watcher.Event[]): VaultChange[] {
  const seen = new Set<string>();
  const changes: VaultChange[] = [];
  for (const event of events) {
    const relative = path.relative(root, event.path);
    const outside =
      relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
    if (relative === '' || outside || isTemporaryName(path.basename(relative))) continue;
    const vaultPath = normalizePath(relative.split(path.sep).join('/'));
    const key = `${event.type}:${vaultPath}`;
    if (seen.has(key)) continue;
    seen.add(key);
    changes.push({ type: event.type, path: vaultPath });
  }
  return changes;
}
