import type { ExternalLibraries, PdfTextItem } from '@mycel/api-v2';
import { t } from '@mycel/i18n';

/** Nach „Ein-“ am Zeilenende gehört der Strich zum Wort: „Ein- und Ausgabe“. */
const CONJUNCTION = /^(?:und|oder|bzw|sowie|als|bis)\b/;

/**
 * Setzt die Textstücke einer Seite zu durchsuchbarem Text zusammen. Zeilen auf der Seite sind nur
 * Umbruch, deshalb wird aus dem Zeilenende ein Leerzeichen und aus „Virtuali-“ und „sierung“
 * wieder ein Wort.
 */
export function pdfPageText(items: readonly PdfTextItem[]): string {
  const lines = [''];
  let previous: number | null = null;
  for (const { str = '', hasEOL, transform, height = 0 } of items) {
    // Name und Datum in der Fußzeile etwa stehen untereinander, ohne dass PDF.js es meldet.
    const bottom = transform?.[5] ?? null;
    if (bottom !== null && str.trim() !== '') {
      if (previous !== null && Math.abs(bottom - previous) > height) lines.push('');
      previous = bottom;
    }
    lines[lines.length - 1] += str;
    if (hasEOL) lines.push('');
  }
  let text = '';
  for (const raw of lines) {
    const line = raw.replaceAll('\u00ad', '').replace(/\s+/g, ' ').trim();
    if (line === '') continue;
    if (/\p{L}-$/u.test(text) && /^\p{L}/u.test(line) && !CONJUNCTION.test(line)) {
      // Vor einem Großbuchstaben bleibt der Strich: „IT-“ und „Infrastruktur“.
      text = /^\p{Ll}/u.test(line) ? text.slice(0, -1) + line : text + line;
    } else {
      text += text === '' ? line : ` ${line}`;
    }
  }
  // Manche PDFs speichern „ü“ als „u“ mit eigenem Trema.
  return text.normalize('NFC');
}

/**
 * Der Text eines PDF, je Seite ein Eintrag; ohne Textebene (Scans) sind die Einträge leer. `null`,
 * wenn PDF.js die Datei nicht lesen kann oder sie ein Passwort verlangt. Wirft nur, wenn PDF.js
 * selbst fehlt.
 */
export async function readPdfPages(
  libraries: ExternalLibraries,
  data: ArrayBuffer,
  document: Document,
  isCancelled: () => boolean = () => false,
): Promise<string[] | null> {
  const task = await libraries.openPdf(new Uint8Array(data), document);
  const locked = new Promise<never>((_, reject) => {
    task.onPassword = () => reject(new Error(t('pdf.askPassword')));
  });
  try {
    const pdf = await Promise.race([task.promise, locked]);
    const pages: string[] = [];
    for (let number = 1; number <= pdf.numPages && !isCancelled(); number++) {
      const page = await pdf.getPage(number);
      // Eine einzelne kaputte Seite soll nicht den Rest des Dokuments verstecken.
      const content = await page.getTextContent().catch(() => ({ items: [] }));
      pages.push(pdfPageText(content.items));
      page.cleanup();
    }
    return pages;
  } catch {
    return null;
  } finally {
    void task.destroy().catch(() => undefined);
  }
}
