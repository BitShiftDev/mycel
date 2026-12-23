import {
  WorkerMetadataParser,
  WorkerSearchBackend,
  type MetadataParser,
  type SearchBackend,
} from '@mycel/core';
import { currentLanguage } from '@mycel/i18n';

let worker: Worker | null = null;

/**
 * Der Index-Worker: parst Notizen für den Metadaten-Index und hält die Volltextsuche, damit
 * beides den UI-Thread nicht blockiert (Bauplan 5, P2). Grammatik und YAML landen dadurch nur im
 * Worker-Bundle.
 *
 * Der Worker lebt so lange wie die App; nacheinander geöffnete Vaults teilen ihn.
 */
function indexWorker(): Worker {
  worker ??= new Worker(new URL('../index.worker', import.meta.url), {
    type: 'module',
    // Der Worker liest daraus seine Sprache, denn Startargumente hat er nicht.
    name: `mycel-index:${currentLanguage()}`,
  });
  return worker;
}

export function createMetadataParser(): MetadataParser {
  return new WorkerMetadataParser(indexWorker());
}

export function createSearchBackend(): SearchBackend {
  return new WorkerSearchBackend(indexWorker());
}
