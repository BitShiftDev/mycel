import type { MessageEndpoint } from '@mycel/core';
import { serveMetadataParser, serveSearchIndex } from '@mycel/worker';

// Einstieg des Index-Workers (Bauplan 5, P2): Parser für den Metadaten-Index und Volltextsuche.
// Kein `lib: webworker`, damit die Datei im selben TypeScript-Programm wie die App bleibt;
// `self` hat im Worker die Form eines Endpunkts.
const endpoint = self as unknown as MessageEndpoint;
serveMetadataParser(endpoint);
serveSearchIndex(endpoint);
