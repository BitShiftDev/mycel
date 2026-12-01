import {
  isParseRequest,
  type MessageEndpoint,
  type MetadataParser,
  type ParseResponse,
} from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Beantwortet Parse-Anfragen auf einem Endpunkt; im Worker mit `serveMetadataParser(self)`.
 * Liefert eine Funktion zum Abmelden.
 */
export function serveMetadataParser(endpoint: MessageEndpoint): () => void {
  const listener = (event: MessageEvent) => {
    const request: unknown = event.data;
    if (!isParseRequest(request)) return;
    let response: ParseResponse;
    try {
      response = { kind: 'mycel:parsed', id: request.id, metadata: extractMetadata(request.text) };
    } catch (error) {
      response = { kind: 'mycel:parse-failed', id: request.id, error: messageOf(error) };
    }
    endpoint.postMessage(response);
  };
  endpoint.addEventListener('message', listener);
  endpoint.start?.();
  return () => endpoint.removeEventListener('message', listener);
}

/** Parser im selben Thread, für Tests und Umgebungen ohne Worker. */
export const inlineMetadataParser: MetadataParser = {
  parse: async (text) => extractMetadata(text),
};
