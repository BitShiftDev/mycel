import {
  extractMetadata,
  parseFrontMatterAliases,
  type CachedMetadata,
  type LinkCounts,
  type LinkReference,
  type MetadataCache as MetadataIndex,
  type MetadataEvent,
} from '@mycel/api-v2';
import { Events } from '../api/events';
import { BlockCache } from './block-cache';
import { entryOf, wrapEntry, type TFile } from './files';
import { isIgnoredPath } from './user-ignore';
import type { Vault } from './vault';

/** Ein Eintrag aus {@link MetadataCache.getLinkSuggestions}. */
export interface LinkSuggestion {
  readonly file: TFile | null;
  readonly path: string;
  readonly alias?: string;
}

/**
 * `app.metadataCache` (Bauplan 6.2, Stufe 1): bildet den Index aus `@mycel/core` auf die
 * Plugin-API ab. `resolvedLinks` und `unresolvedLinks` sind dieselben Objekte wie im Index, also
 * immer aktuell, auch wenn ein Plugin sie sich gemerkt hat.
 */
export class MetadataCache extends Events {
  /** Inoffiziell (Bauplan 6.2, Stufe 3), siehe {@link BlockCache}. */
  readonly blockCache: BlockCache;
  readonly #index: MetadataIndex;
  readonly #vault: Vault;
  /** Ob `initialized` schon gemeldet ist oder der Index schon fertig war. */
  #announced: boolean;

  constructor(index: MetadataIndex, vault: Vault) {
    super();
    this.#index = index;
    this.#vault = vault;
    this.blockCache = new BlockCache(vault);
    this.#announced = index.initialized;
    index.on((event) => this.#forward(event));
  }

  get resolvedLinks(): LinkCounts {
    return this.#index.resolvedLinks;
  }

  get unresolvedLinks(): LinkCounts {
    return this.#index.unresolvedLinks;
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): ob der Index einmal vollständig ist. Breadcrumbs wartet
   * sonst auf das Ereignis `initialized`, bevor es seinen Graphen baut.
   */
  get initialized(): boolean {
    return this.#index.initialized;
  }

  getFileCache(file: TFile): CachedMetadata | null {
    return this.#index.getCache(file.path);
  }

  getCache(path: string): CachedMetadata | null {
    return this.#index.getCache(path);
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): ob der Pfad unter „Ausgeschlossene Dateien“ fällt
   * (`userIgnoreFilters` in `app.json`). TaskNotes und Omnisearch blenden solche Dateien aus oder
   * stufen sie herab. Mycels eigene Suche und Graph beachten die Liste noch nicht.
   */
  isUserIgnored(path: string): boolean {
    return isIgnoredPath(path, this.#vault.getConfig('userIgnoreFilters'));
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): Pfade aller Notizen mit Metadaten, etwa für Tag Wrangler. */
  getCachedFiles(): string[] {
    return this.#index.cachedPaths();
  }

  getFirstLinkpathDest(linkpath: string, sourcePath: string): TFile | null {
    const file = this.#index.getFirstLinkpathDest(linkpath, sourcePath);
    return file ? wrapEntry(file, this.#vault) : null;
  }

  fileToLinktext(file: TFile, sourcePath: string, omitMdExtension?: boolean): string {
    return this.#index.fileToLinktext(entryOf(file), sourcePath, omitMdExtension);
  }

  /**
   * Inoffiziell (Stufe 3): die Links einer Datei neu auflösen. Mycels Index tut das selbst; die
   * Methode gibt es, weil Advanced Canvas sie einwickelt, um eigene Links zu ergänzen. Mycel ruft
   * sie nicht auf.
   */
  resolveLinks(_path: string): void {}

  /** Inoffiziell (Stufe 3): jeder Verweis jeder Notiz mit ihrem Pfad (Achievements zählt sie). */
  iterateReferences(callback: (path: string, reference: LinkReference) => unknown): void {
    for (const path of this.#index.cachedPaths()) {
      const cache = this.#index.getCache(path);
      const references = [
        ...(cache?.links ?? []),
        ...(cache?.embeds ?? []),
        ...(cache?.frontmatterLinks ?? []),
      ];
      for (const reference of references) callback(path, reference);
    }
  }

  /**
   * Inoffiziell (Stufe 3): ob keine Notiz mehr auf den Index wartet. Mycel meldet dafür nur den
   * ersten vollständigen Durchlauf; spätere Änderungen kommen über `changed`.
   */
  isCacheClean(): boolean {
    return this.#index.initialized;
  }

  /** Inoffiziell (Stufe 3): ruft `callback` sofort oder sobald {@link isCacheClean} gilt. */
  onCleanCache(callback: () => unknown): void {
    if (this.isCacheClean()) {
      callback();
      return;
    }
    const ref = this.on('initialized', () => {
      this.offref(ref);
      callback();
    });
  }

  /** Inoffiziell (Stufe 3): die Metadaten eines Inhalts, ohne ihn in den Index zu nehmen. */
  computeFileMetadataAsync(data: ArrayBuffer): Promise<CachedMetadata> {
    return Promise.resolve(extractMetadata(new TextDecoder().decode(data)));
  }

  /**
   * Inoffiziell, aber verbreitet (Bauplan 6.2, Stufe 3): alle Tags im Vault mit der Zahl ihrer
   * Vorkommen, Schlüssel mit `#`, wie sie in den Notizen stehen.
   */
  getTags(): Record<string, number> {
    return this.#index.getTags();
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): alles, was sich als Link vorschlagen lässt: jede Datei,
   * jede Notiz noch einmal je Alias und die Ziele fehlender Links (`file: null`). Fantasy
   * Statblocks baut daraus sein Verzeichnis der Aliasse.
   */
  getLinkSuggestions(): LinkSuggestion[] {
    const suggestions: LinkSuggestion[] = [];
    for (const file of this.#vault.getFiles()) {
      suggestions.push({ file, path: file.path });
      const aliases = parseFrontMatterAliases(this.getCache(file.path)?.frontmatter) ?? [];
      for (const alias of aliases) suggestions.push({ file, path: file.path, alias });
    }
    const missing = new Set(Object.values(this.unresolvedLinks).flatMap(Object.keys));
    for (const path of missing) suggestions.push({ file: null, path });
    return suggestions;
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): Verweise auf `file` je Quellpfad. Plugins lesen das
   * Ergebnis über `data` (eine `Map`), `keys()` und `get()`; diese Form folgt ihrem Gebrauch in
   * offenen Plugin-Quellen.
   */
  getBacklinksForFile(file: TFile): BacklinkReferences {
    return new BacklinkReferences(this.#index.getBacklinksForFile(entryOf(file)));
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
        if (!this.#announced && this.#index.initialized) {
          this.#announced = true;
          this.trigger('initialized');
        }
        this.trigger('resolved');
        break;
    }
  }
}

/** Ergebnis von `getBacklinksForFile`: Verweise je Quellpfad. */
export class BacklinkReferences {
  constructor(readonly data: Map<string, LinkReference[]>) {}

  get(sourcePath: string): LinkReference[] | null {
    return this.data.get(sourcePath) ?? null;
  }

  keys(): string[] {
    return [...this.data.keys()];
  }
}
