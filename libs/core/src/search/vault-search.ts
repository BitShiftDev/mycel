import type { Unsubscribe } from '../events/emitter';
import type { MetadataCache } from '../metadata/metadata-cache';
import type { Vault } from '../vault/vault';
import { VaultFile } from '../vault/vault-entry';
import type { SearchBackend } from './search-backend';
import type { SearchHit, SearchOptions } from './search-engine';

function isNote(file: VaultFile): boolean {
  return file.extension.toLowerCase() === 'md';
}

/** Dateien, deren Text nicht aus dem Index kommt, sondern über {@link VaultSearch.setPages}. */
export function isPdf(file: VaultFile): boolean {
  return file.extension.toLowerCase() === 'pdf';
}

/**
 * Volltextsuche über den offenen Vault (Bauplan 5, P2): hält die Suche im Worker auf dem Stand
 * des Index. Text und Metadaten kommen aus den `changed`-Ereignissen des {@link MetadataCache};
 * so liest niemand eine Notiz zweimal von der Festplatte, und die Suche sieht genau den Stand,
 * den der Index gerade gilt. Umbenennen meldet der Index nicht, das kommt vom Vault. Den Text von
 * PDFs liest die Oberfläche und reicht ihn über {@link setPages} herein.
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
        const { entry } = event;
        if (!(entry instanceof VaultFile)) return;
        if (event.type === 'delete' && isPdf(entry)) backend.delete(entry.path);
        if (event.type !== 'rename') return;
        // Wird aus einer Notiz etwas anderes, meldet der Index `deleted` schon mit dem neuen Pfad.
        const sameKind = isPdf(entry) ? /\.pdf$/i.test(event.oldPath) : isNote(entry);
        if (sameKind) backend.rename(event.oldPath, entry.path);
        else backend.delete(event.oldPath);
      }),
    ];
  }

  /** Text eines PDF, je Seite ein Eintrag; ersetzt, was vorher da war. */
  setPages(file: VaultFile, pages: readonly string[]): void {
    if (!this.disposed && this.vault.getFile(file.path) === file) {
      this.backend.setPages(file.path, pages);
    }
  }

  /**
   * Notizen und PDFs, auf die die Abfrage passt. Wirft `SearchQueryError` bei einem Syntaxfehler.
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
