import { WorkerMetadataParser, type MetadataParser } from '@mycel/core';

/**
 * Parser für den Metadaten-Index als Web Worker, damit Parsen den UI-Thread nicht blockiert
 * (Bauplan 5, P2). Grammatik und YAML landen dadurch nur im Worker-Bundle.
 *
 * Der Worker lebt so lange wie die App; nacheinander geöffnete Vaults teilen ihn.
 */
export function createMetadataParser(): MetadataParser {
  const worker = new Worker(new URL('../index.worker', import.meta.url), {
    type: 'module',
    name: 'mycel-index',
  });
  return new WorkerMetadataParser(worker);
}
