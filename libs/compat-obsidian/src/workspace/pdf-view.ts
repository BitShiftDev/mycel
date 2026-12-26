import type { PdfViewer, PdfView as PdfRuntime } from '@mycel/api-v2';
import { InternalView } from './internal-view-base';
import type { WorkspaceLeaf } from './workspace-leaf';

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): der Weg, auf dem Plugins die gezeigte Seite eines PDF lesen,
 * `viewer.child.pdfViewer.page`. Mehr vom Viewer dahinter gibt es für Plugins nicht.
 */
export interface PdfViewerHandle {
  readonly child: { readonly pdfViewer: { readonly page: number | undefined } };
}

/** `current` liefert den Viewer, solange ein Dokument offen ist; die Seite zählt ab 1. */
export function pdfViewerHandle(current: () => PdfViewer | null): PdfViewerHandle {
  return {
    child: {
      pdfViewer: {
        get page() {
          return current()?.page;
        },
      },
    },
  };
}

/** Die PDF-Ansicht, wie Plugins sie über `leaf.view` sehen. */
export class PdfView extends InternalView {
  readonly viewer: PdfViewerHandle;

  constructor(leaf: WorkspaceLeaf, view: PdfRuntime) {
    super(leaf, view);
    this.viewer = pdfViewerHandle(() => view.viewer);
  }
}
