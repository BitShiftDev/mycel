import type { MessageEndpoint } from '@mycel/core';
import { serveGraphLayout } from '@mycel/worker';

// Einstieg des Layout-Workers der Graph-Ansicht (Bauplan 5, P4: Layout im Worker). Je offenem
// Graph ein eigener Worker, damit das Rechnen Index und Suche nicht aufhält; d3-force landet so
// nur in diesem Bundle.
serveGraphLayout(self as unknown as MessageEndpoint);
