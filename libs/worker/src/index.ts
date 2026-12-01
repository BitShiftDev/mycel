/**
 * @mycel/worker: Indexer, Volltextsuche (SQLite FTS5) und Graph-Layout außerhalb des UI-Threads.
 *
 * Der Index ist nur Cache und jederzeit aus den Markdown-Dateien neu aufbaubar
 * (Bauplan 1, Grundsatz 1). Protokoll und Client für den UI-Thread liegen in `@mycel/core`.
 */
export { inlineMetadataParser, serveMetadataParser } from './metadata/metadata-worker';
