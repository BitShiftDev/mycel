import { t } from '@mycel/i18n';
import type { CachedMetadata } from './cached-metadata';
import type { MetadataParser } from './metadata-cache';
import { isParseResponse, type MessageEndpoint } from './metadata-protocol';

// Der Client liegt im Kern, nicht in `@mycel/worker`: So lädt der UI-Thread weder Grammatik noch
// YAML; beides bleibt im Worker-Bundle.

/**
 * {@link MetadataParser} über einen Worker: Der UI-Thread liest nur Dateien, geparst wird
 * nebenher (Bauplan 5, P2; Performance-Budget aus Bauplan 10, Schritt 5).
 */
export class WorkerMetadataParser implements MetadataParser {
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (metadata: CachedMetadata) => void; reject: (error: Error) => void }
  >();
  private readonly listener = (event: MessageEvent) => this.receive(event.data);
  private closed = false;

  constructor(private readonly endpoint: MessageEndpoint) {
    endpoint.addEventListener('message', this.listener);
    endpoint.start?.();
  }

  parse(text: string): Promise<CachedMetadata> {
    if (this.closed) return Promise.reject(new Error(t('search.indexStopped')));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.endpoint.postMessage({ kind: 'mycel:parse', id, text });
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

  private receive(response: unknown): void {
    if (!isParseResponse(response)) return;
    const request = this.pending.get(response.id);
    if (!request) return;
    this.pending.delete(response.id);
    if (response.kind === 'mycel:parsed') request.resolve(response.metadata);
    else request.reject(new Error(t('search.parseFailed', { reason: response.error })));
  }
}
