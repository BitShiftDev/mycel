import type { ExternalLibraries, PdfTextItem } from '@mycel/api-v2';
import { pdfPageText, readPdfPages } from './pdf-text';

const lines = (...texts: string[]): PdfTextItem[] =>
  texts.map((str) => ({ str, hasEOL: true }) as PdfTextItem);

describe('pdfPageText', () => {
  it('macht aus Zeilen fließenden Text und setzt getrennte Wörter zusammen', () => {
    expect(pdfPageText(lines('Die Virtuali-', 'sierung  teilt', '', 'Hardware.'))).toBe(
      'Die Virtualisierung teilt Hardware.',
    );
    expect(pdfPageText(lines('Ein-', 'und Ausgabe'))).toBe('Ein- und Ausgabe');
    expect(pdfPageText(lines('IT-', 'Infrastruktur'))).toBe('IT-Infrastruktur');
    expect(pdfPageText(lines('U\u0308bung', 'Hyper\u00advisor'))).toBe('Übung Hypervisor');
  });

  it('fügt Stücke einer Zeile ohne Lücke aneinander', () => {
    expect(pdfPageText([{ str: 'Hyper' }, { str: 'visor' }] as PdfTextItem[])).toBe('Hypervisor');
  });

  it('trennt Stücke auf verschiedener Höhe, hochgestellte Zeichen nicht', () => {
    const at = (str: string, bottom: number) => ({
      str,
      height: 10,
      transform: [10, 0, 0, 10, 50, bottom],
    });
    const items = [at('Dozent', 40), at('12.12.2026', 20), at(' m', 20), at('2', 24)];
    expect(pdfPageText(items)).toBe('Dozent 12.12.2026 m2');
  });
});

describe('readPdfPages', () => {
  const libraries = (task: object) =>
    ({ openPdf: async () => task }) as unknown as ExternalLibraries;
  const page = (getTextContent: () => Promise<unknown>) => ({ getTextContent, cleanup: () => {} });
  const destroy = vi.fn(async () => {});

  beforeEach(() => destroy.mockClear());

  it('liest jede Seite; eine kaputte Seite bleibt leer', async () => {
    const pages = [
      page(async () => ({ items: lines('Eins') })),
      page(async () => Promise.reject(new Error('kaputt'))),
      page(async () => ({ items: lines('Drei') })),
    ];
    const promise = Promise.resolve({ numPages: 3, getPage: async (n: number) => pages[n - 1] });
    const read = readPdfPages(libraries({ promise, destroy }), new ArrayBuffer(1), document);
    expect(await read).toEqual(['Eins', '', 'Drei']);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('gibt bei Passwort oder kaputter Datei auf', async () => {
    const locked: {
      promise: Promise<never>;
      destroy: () => Promise<void>;
      onPassword?: () => void;
    } = { promise: new Promise<never>(() => {}), destroy };
    const read = readPdfPages(libraries(locked), new ArrayBuffer(1), document);
    await vi.waitFor(() => expect(locked.onPassword).toBeTypeOf('function'));
    locked.onPassword?.();
    expect(await read).toBeNull();

    const broken = { promise: Promise.reject(new Error('Invalid PDF')), destroy };
    expect(await readPdfPages(libraries(broken), new ArrayBuffer(1), document)).toBeNull();
  });
});
