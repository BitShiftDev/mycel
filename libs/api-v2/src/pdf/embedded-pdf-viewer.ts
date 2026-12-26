import type { PdfViewer } from './pdf-viewer';

/** Eigene Datei, damit Abfragen nicht den Viewer samt PDF.js nachladen. */
const viewers = new WeakMap<Element, PdfViewer>();

/** Merkt sich den Viewer einer Einbettung; `null`, sobald sie entladen ist. */
export function setEmbeddedPdfViewer(embed: Element, viewer: PdfViewer | null): void {
  if (viewer) viewers.set(embed, viewer);
  else viewers.delete(embed);
}

/** Der Viewer der ersten PDF-Einbettung in `root`, etwa um die gezeigte Seite zu lesen. */
export function embeddedPdfViewer(root: Element): PdfViewer | null {
  for (const embed of root.querySelectorAll('.pdf-embed')) {
    const viewer = viewers.get(embed);
    if (viewer) return viewer;
  }
  return null;
}
