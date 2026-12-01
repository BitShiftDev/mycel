import type { Unsubscribe } from '../events/emitter';
import type { MetadataCache } from '../metadata/metadata-cache';
import type { Vault } from '../vault/vault';
import { VaultFile } from '../vault/vault-entry';
import type { SearchBackend } from './search-backend';
import type { SearchHit, SearchOptions } from './search-engine';

function isNote(file: VaultFile): boolean {
  return file.extension.toLowerCase() === 'md';
}

/**
 * Volltextsuche über den offenen Vault (Bauplan 5, P2): hält die Suche im Worker auf dem Stand
 * des Index. Text und Metadaten kommen aus den `changed`-Ereignissen des {@link MetadataCache};
 * so liest niemand eine Notiz zweimal von der Festplatte, und die Suche sieht genau den Stand,
 * den der Index gerade gilt. Umbenennen meldet der Index nicht, das kommt vom Vault.
 *
 * Muss vor `metadataCache.initialize()` entstehen, sonst fehlen die schon gelesenen Notizen.
 */
export class VaultSearch {
  private readonly unsubscribes: Unsubscribe[];
  private disposed = false;

  constructor(
    private readonly vault: Vault,
    metadataCache: MetadataCache,
    private readonly backend: SearchBackend,
  ) {
    this.unsubscribes = [
      metadataCache.on((event) => {
        if (event.type === 'changed') backend.set(event.file.path, event.data, event.cache);
        else if (event.type === 'deleted') backend.delete(event.file.path);
      }),
      vault.on((event) => {
        if (event.type !== 'rename' || !(event.entry instanceof VaultFile)) return;
        // Wird aus einer Notiz etwas anderes, meldet der Index `deleted` schon mit dem neuen Pfad.
        if (isNote(event.entry)) backend.rename(event.oldPath, event.entry.path);
        else backend.delete(event.oldPath);
      }),
    ];
  }

  /**
   * Notizen, auf die die Abfrage passt. Wirft `SearchQueryError` bei einem Syntaxfehler.
   * Treffer zu Dateien, die es inzwischen nicht mehr gibt, fallen weg.
   */
  async search(query: string, options?: SearchOptions): Promise<SearchHit[]> {
    if (this.disposed) return [];
    const hits = await this.backend.search(query, options);
    return hits.filter((hit) => this.vault.getFile(hit.path) !== null);
  }

  /** Meldet sich ab und leert die Suche im Worker, der den nächsten Vault bedient. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const unsubscribe of this.unsubscribes) unsubscribe();
    this.backend.clear();
  }
}
