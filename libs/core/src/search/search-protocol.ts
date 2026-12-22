import type { CachedMetadata } from '../metadata/cached-metadata';
import type { SearchHit, SearchOptions } from './search-engine';

/**
 * Nachrichten zwischen Renderer und Index-Worker für die Volltextsuche (Bauplan 5, P2). Text und
 * Metadaten kommen vom Renderer, sobald der Index eine Notiz gelesen hat; zurück kommen nur
 * Suchergebnisse. Aktualisierungen haben keine Antwort, der Worker arbeitet Nachrichten der
 * Reihe nach ab.
 */
export type SearchRequest =
  | {
      readonly kind: 'mycel:search-set';
      readonly path: string;
      readonly text: string;
      readonly cache: CachedMetadata | null;
    }
  | {
      readonly kind: 'mycel:search-set-pages';
      readonly path: string;
      readonly pages: readonly string[];
    }
  | { readonly kind: 'mycel:search-delete'; readonly path: string }
  | { readonly kind: 'mycel:search-rename'; readonly from: string; readonly to: string }
  | { readonly kind: 'mycel:search-clear' }
  | {
      readonly kind: 'mycel:search-query';
      readonly id: number;
      readonly query: string;
      readonly options: SearchOptions;
    };

export type SearchResponse =
  | { readonly kind: 'mycel:search-result'; readonly id: number; readonly hits: SearchHit[] }
  | {
      readonly kind: 'mycel:search-failed';
      readonly id: number;
      readonly error: string;
      /** Fehler in der Abfrage selbst, nicht im Worker. */
      readonly syntax: boolean;
    };

const REQUEST_KINDS = new Set<string>([
  'mycel:search-set',
  'mycel:search-set-pages',
  'mycel:search-delete',
  'mycel:search-rename',
  'mycel:search-clear',
  'mycel:search-query',
]);

export function isSearchRequest(value: unknown): value is SearchRequest {
  const kind = (value as { kind?: unknown } | null)?.kind;
  return typeof kind === 'string' && REQUEST_KINDS.has(kind);
}

export function isSearchResponse(value: unknown): value is SearchResponse {
  const kind = (value as { kind?: unknown } | null)?.kind;
  return (
    (kind === 'mycel:search-result' || kind === 'mycel:search-failed') &&
    typeof (value as { id?: unknown }).id === 'number'
  );
}
