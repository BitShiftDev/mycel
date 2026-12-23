import type { PrintDocumentOptions } from './print-document';

/** Baut die Seite für Druck und PDF; der Code dafür lädt erst beim ersten Drucken. */
export async function buildPrintDocument(options: PrintDocumentOptions): Promise<string> {
  return (await import('./print-document')).buildPrintDocument(options);
}
