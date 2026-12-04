/**
 * @mycel/worker: Indexer, Volltextsuche und Graph-Layout außerhalb des UI-Threads.
 *
 * Der Index ist nur Cache und jederzeit aus den Markdown-Dateien neu aufbaubar
 * (Bauplan 1, Grundsatz 1). Protokoll und Client für den UI-Thread liegen in `@mycel/core`.
 */
export { inlineMetadataParser, serveMetadataParser } from './metadata/metadata-worker';
export { serveSearchIndex } from './search/search-worker';
export { ForceLayout } from './graph/force-layout';
export { serveGraphLayout, type LayoutScheduler } from './graph/graph-worker';
