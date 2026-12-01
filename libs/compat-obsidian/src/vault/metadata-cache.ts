import {
  getAllTags,
  type CachedMetadata,
  type LinkCounts,
  type MetadataCache as MetadataIndex,
  type MetadataEvent,
} from '@mycel/api-v2';
import { Events } from '../api/events';
import { entryOf, wrapEntry, type TFile } from './files';
import type { Vault } from './vault';

/**
 * `app.metadataCache` (Bauplan 6.2, Stufe 1): bildet den Index aus `@mycel/core` auf die
 * Plugin-API ab. `resolvedLinks` und `unresolvedLinks` sind dieselben Objekte wie im Index, also
 * immer aktuell, auch wenn ein Plugin sie sich gemerkt hat.
 */
export class MetadataCache extends Events {
  readonly #index: MetadataIndex;
  readonly #vault: Vault;

  constructor(index: MetadataIndex, vault: Vault) {
    super();
    this.#index = index;
    this.#vault = vault;
    index.on((event) => this.#forward(event));
  }

  get resolvedLinks(): LinkCounts {
    return this.#index.resolvedLinks;
  }

  get unresolvedLinks(): LinkCounts {
    return this.#index.unresolvedLinks;
  }

  getFileCache(file: TFile): CachedMetadata | null {
    return this.#index.getCache(file.path);
  }

  getCache(path: string): CachedMetadata | null {
    return this.#index.getCache(path);
  }

  getFirstLinkpathDest(linkpath: string, sourcePath: string): TFile | null {
    const file = this.#index.getFirstLinkpathDest(linkpath, sourcePath);
    return file ? wrapEntry(file, this.#vault) : null;
  }

  fileToLinktext(file: TFile, sourcePath: string, omitMdExtension?: boolean): string {
    return this.#index.fileToLinktext(entryOf(file), sourcePath, omitMdExtension);
  }

  /**
   * Inoffiziell, aber verbreitet (Bauplan 6.2, Stufe 3): alle Tags im Vault mit der Zahl ihrer
   * Vorkommen, Schlüssel mit `#`, wie sie in den Notizen stehen.
   */
  getTags(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const file of this.#vault.getMarkdownFiles()) {
      const cache = this.#index.getCache(file.path);
      for (const tag of (cache && getAllTags(cache)) ?? []) counts[tag] = (counts[tag] ?? 0) + 1;
    }
    return counts;
  }

  #forward(event: MetadataEvent): void {
    switch (event.type) {
      case 'changed':
        this.trigger('changed', wrapEntry(event.file, this.#vault), event.data, event.cache);
        break;
      case 'deleted':
        this.trigger('deleted', wrapEntry(event.file, this.#vault), event.prevCache);
        break;
      case 'resolve':
        this.trigger('resolve', wrapEntry(event.file, this.#vault));
        break;
      case 'resolved':
        this.trigger('resolved');
        break;
    }
  }
}
