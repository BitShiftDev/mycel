import { t } from '@mycel/i18n';
import type { CachedMetadata } from '../metadata/cached-metadata';
import type { MessageEndpoint } from '../metadata/metadata-protocol';
import { SearchEngine, type SearchHit, type SearchOptions } from './search-engine';
import { SearchQueryError } from './search-query';
import { isSearchResponse, type SearchRequest } from './search-protocol';

/**
 * Wo die Volltextsuche läuft: in der App im Index-Worker, in Tests im selben Thread. Der Kern
 * kennt den Worker nicht, er kommt von außen (Bauplan 4.1, Regel 2).
 */
export interface SearchBackend {
  set(path: string, text: string, cache: CachedMetadata | null): void;
  /** Nimmt den Text eines PDF auf, je Seite ein Eintrag. */
  setPages(path: string, pages: readonly string[]): void;
  delete(path: string): void;
  rename(from: string, to: string): void;
  /** Vergisst alle Notizen, etwa beim Schließen des Vaults. */
  clear(): void;
  /** Wirft {@link SearchQueryError} bei einem Syntaxfehler in der Abfrage. */
  search(query: string, options?: SearchOptions): Promise<SearchHit[]>;
}

/** Suche im selben Thread, für Tests und Umgebungen ohne Worker. */
export function createInlineSearchBackend(engine = new SearchEngine()): SearchBackend {
  return {
    set: (path, text, cache) => engine.set(path, text, cache),
    setPages: (path, pages) => engine.setPages(path, pages),
    delete: (path) => engine.delete(path),
    rename: (from, to) => engine.rename(from, to),
    clear: () => engine.clear(),
    search: async (query, options) => engine.search(query, options),
  };
}

// Der Client liegt im Kern wie `WorkerMetadataParser`: Der UI-Thread lädt so nur das Protokoll.

/** {@link SearchBackend} über einen Worker, der `serveSearchIndex` aus `@mycel/worker` ausführt. */
export class WorkerSearchBackend implements SearchBackend {
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (hits: SearchHit[]) => void; reject: (error: Error) => void }
  >();
  private readonly listener = (event: MessageEvent) => this.receive(event.data);
  private closed = false;

  constructor(private readonly endpoint: MessageEndpoint) {
    endpoint.addEventListener('message', this.listener);
    endpoint.start?.();
  }

  set(path: string, text: string, cache: CachedMetadata | null): void {
    this.post({ kind: 'mycel:search-set', path, text, cache });
  }

  setPages(path: string, pages: readonly string[]): void {
    this.post({ kind: 'mycel:search-set-pages', path, pages });
  }

  delete(path: string): void {
    this.post({ kind: 'mycel:search-delete', path });
  }

  rename(from: string, to: string): void {
    this.post({ kind: 'mycel:search-rename', from, to });
  }

  clear(): void {
    this.post({ kind: 'mycel:search-clear' });
  }

  search(query: string, options: SearchOptions = {}): Promise<SearchHit[]> {
    if (this.closed) return Promise.reject(new Error(t('search.indexStopped')));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.post({ kind: 'mycel:search-query', id, query, options });
    });
  }

  /** Lässt offene Anfragen scheitern und meldet sich ab; den Worker beendet sein Besitzer. */
  dispose(): void {
    this.closed = true;
    this.endpoint.removeEventListener('message', this.listener);
    const error = new Error(t('search.indexStopped'));
    for (const { reject } of this.pending.values()) reject(error);
    this.pending.clear();
  }

  private post(request: SearchRequest): void {
    if (!this.closed) this.endpoint.postMessage(request);
  }

  private receive(response: unknown): void {
    if (!isSearchResponse(response)) return;
    const request = this.pending.get(response.id);
    if (!request) return;
    this.pending.delete(response.id);
    if (response.kind === 'mycel:search-result') request.resolve(response.hits);
    else if (response.syntax) request.reject(new SearchQueryError(response.error));
    else request.reject(new Error(t('search.failed', { reason: response.error })));
  }
}
