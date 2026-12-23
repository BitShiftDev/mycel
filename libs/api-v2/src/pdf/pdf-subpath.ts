import type { PdfTextRange } from './pdf-quote';

/**
 * Unterpfade von PDF-Links und -Einbettungen wie `#page=3` oder `#page=2&height=400`, nach der
 * Schreibweise aus der öffentlichen Doku zu Einbettungen (Bauplan 5, P4: PDF).
 */
export interface PdfTarget {
  /** Seite ab 1. */
  readonly page?: number;
  /** Höhe einer Einbettung in Pixeln. */
  readonly height?: number;
  /** Markierte Stelle aus `selection=4,0,6,12`: Textstück und Zeichen, Anfang und Ende. */
  readonly range?: PdfTextRange;
}

export function parsePdfSubpath(subpath: string): PdfTarget {
  const target: { page?: number; height?: number; range?: PdfTextRange } = {};
  for (const part of subpath.replace(/^#/, '').split(/[&#]/)) {
    const selection = /^selection=(\d+),(\d+),(\d+),(\d+)$/i.exec(part.trim());
    if (selection) target.range = selection.slice(1).map(Number) as unknown as PdfTextRange;
    const match = /^(page|height)=(\d+)$/i.exec(part.trim());
    const value = Number(match?.[2]);
    if (!match || value < 1) continue;
    target[match[1]!.toLowerCase() as 'page' | 'height'] = value;
  }
  return target;
}

/**
 * Wiki-Link auf eine Seite, wahlweise auf eine Stelle darin; `linktext` ist der Dateiname samt
 * Endung.
 */
export function pdfPageLink(
  linktext: string,
  page: number,
  { range, alias }: { readonly range?: PdfTextRange | undefined; readonly alias?: string } = {},
): string {
  const place = range ? `&selection=${range.join(',')}` : '';
  return `[[${linktext}#page=${page}${place}${alias ? `|${alias}` : ''}]]`;
}
