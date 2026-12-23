import {
  isSearchRequest,
  SearchEngine,
  SearchQueryError,
  type MessageEndpoint,
  type SearchRequest,
  type SearchResponse,
} from '@mycel/core';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Beantwortet Such-Nachrichten auf einem Endpunkt; im Worker mit `serveSearchIndex(self)`
 * (Bauplan 5, P2: Volltextsuche im Worker). Die Notizen liegen im Speicher des Workers, damit
 * eine Suche den UI-Thread nicht blockiert. Suchen warten auf `ready`, denn ihre Fehler brauchen die
 * Texte der Oberfläche; Notizen nimmt der Index sofort an. Liefert eine Funktion zum Abmelden.
 */
export function serveSearchIndex(endpoint: MessageEndpoint, ready?: Promise<unknown>): () => void {
  const engine = new SearchEngine();
  const answer = (request: Extract<SearchRequest, { kind: 'mycel:search-query' }>) => {
    let response: SearchResponse;
    try {
      const hits = engine.search(request.query, request.options);
      response = { kind: 'mycel:search-result', id: request.id, hits };
    } catch (error) {
      response = {
        kind: 'mycel:search-failed',
        id: request.id,
        error: messageOf(error),
        syntax: error instanceof SearchQueryError,
      };
    }
    endpoint.postMessage(response);
  };
  const listener = (event: MessageEvent) => {
    const request: unknown = event.data;
    if (!isSearchRequest(request)) return;
    switch (request.kind) {
      case 'mycel:search-set':
        engine.set(request.path, request.text, request.cache);
        return;
      case 'mycel:search-set-pages':
        engine.setPages(request.path, request.pages);
        return;
      case 'mycel:search-delete':
        engine.delete(request.path);
        return;
      case 'mycel:search-rename':
        engine.rename(request.from, request.to);
        return;
      case 'mycel:search-clear':
        engine.clear();
        return;
      case 'mycel:search-query':
        if (ready) void ready.then(() => answer(request));
        else answer(request);
        return;
    }
  };
  endpoint.addEventListener('message', listener);
  endpoint.start?.();
  return () => endpoint.removeEventListener('message', listener);
}
