import type { MessageEndpoint } from '@mycel/core';
import { DEFAULT_LANGUAGE, loadLanguage, parseLanguage } from '@mycel/i18n';
import { serveMetadataParser, serveSearchIndex } from '@mycel/worker';

// Einstieg des Index-Workers (Bauplan 5, P2): Parser für den Metadaten-Index und Volltextsuche.
// Kein `lib: webworker`, damit die Datei im selben TypeScript-Programm wie die App bleibt;
// `self` hat im Worker die Form eines Endpunkts.
const endpoint = self as unknown as MessageEndpoint;
serveMetadataParser(endpoint);

// Fehler in einer Abfrage meldet die Suche in der Sprache der Oberfläche; sie steht im Namen des
// Workers (`app/index-worker.ts`). Nachrichten kommen schon vorher an, deshalb wartet nur die Antwort.
const language = parseLanguage(self.name.split(':')[1]) ?? DEFAULT_LANGUAGE;
const texts = loadLanguage(language).catch((error: unknown) => console.error(error));
serveSearchIndex(endpoint, texts);
