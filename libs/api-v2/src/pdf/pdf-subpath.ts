/**
 * Unterpfade von PDF-Links und -Einbettungen wie `#page=3` oder `#page=2&height=400`, nach der
 * Schreibweise aus der öffentlichen Doku zu Einbettungen (Bauplan 5, P4: PDF).
 */
export interface PdfTarget {
  /** Seite ab 1. */
  readonly page?: number;
  /** Höhe einer Einbettung in Pixeln. */
  readonly height?: number;
}

export function parsePdfSubpath(subpath: string): PdfTarget {
  const target: { page?: number; height?: number } = {};
  for (const part of subpath.replace(/^#/, '').split(/[&#]/)) {
    const match = /^(page|height)=(\d+)$/i.exec(part.trim());
    const value = Number(match?.[2]);
    if (!match || value < 1) continue;
    target[match[1]!.toLowerCase() as 'page' | 'height'] = value;
  }
  return target;
}

/** Wiki-Link auf eine Seite, zum Kopieren; `linktext` ist der Dateiname samt Endung. */
export function pdfPageLink(linktext: string, page: number): string {
  return `[[${linktext}#page=${page}]]`;
}
