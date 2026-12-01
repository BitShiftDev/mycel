import type { MessageEndpoint } from '@mycel/core';
import { serveMetadataParser } from '@mycel/worker';

// Einstieg des Index-Workers (Bauplan 5, P2). Kein `lib: webworker`, damit die Datei im selben
// TypeScript-Programm wie die App bleibt; `self` hat im Worker die Form eines Endpunkts.
serveMetadataParser(self as unknown as MessageEndpoint);
