import { isPdf } from '@mycel/core';
import type { CorePluginContext } from '../session/core-plugin';
import { PdfSearchIndex } from './pdf-search-index';
import { PdfSearchStatus } from './pdf-search-status';
import { readPdfPages } from './pdf-text';
import { openPdfTextStore } from './pdf-text-store';

/** Spätestens nach dieser Zeit geht es mit dem nächsten PDF weiter, auch wenn viel los ist. */
const IDLE: IdleRequestOptions = { timeout: 1000 };

/**
 * Liest die PDFs für die Volltextsuche, sobald der Index der Notizen steht: Die Notizen sollen
 * zuerst zu finden sein, und PDF.js kommt so nicht in den Start der App.
 */
export async function startPdfSearch(context: CorePluginContext): Promise<void> {
  const { info, workbench, vault, metadataCache, search, injector, disposables } = context;
  const window = workbench.document.defaultView;
  if (!search || !window) return;
  const status = injector.get(PdfSearchStatus);
  // Auch bevor das Lesen beginnt, fehlen diese Treffer schon.
  status.update(vault.files().filter(isPdf).length);
  let closed = false;
  disposables.add(() => {
    closed = true;
    status.update(0);
  });
  await metadataCache.whenIdle();
  if (closed) return;
  const onError = (error: unknown) => console.warn('PDFs in der Suche:', error);
  const store = await openPdfTextStore(window.indexedDB, info.root).catch((error: unknown) => {
    onError(error);
    return null;
  });
  if (closed) return store?.close();
  const index = new PdfSearchIndex({
    vault,
    search,
    store,
    read: (data, isCancelled) =>
      readPdfPages(workbench.libraries, data, workbench.document, isCancelled),
    idle: () => new Promise((resolve) => window.requestIdleCallback(() => resolve(), IDLE)),
    onProgress: (waiting) => status.update(waiting),
    onError,
  });
  disposables.add(index);
  await index.start();
}
