import { mergeText } from '@mycel/core';
import { mergeCanvas, parseCanvas, serializeCanvas } from '@mycel/core/canvas';

export interface MergedContents {
  readonly data: Uint8Array;
  /** Die andere Fassung steckt nicht ganz in `data` und muss als Kopie erhalten bleiben. */
  readonly conflict: boolean;
}

/**
 * Textformate, die ein Abgleich nach Zeilen zerstören könnte. Hier bleibt bei Änderungen auf beiden
 * Seiten immer die eigene Fassung, und die andere liegt daneben.
 */
const STRUCTURED = new Set([
  'base',
  'drawio',
  'excalidraw',
  'htm',
  'html',
  'ics',
  'ipynb',
  'json',
  'svg',
  'xml',
  'yaml',
  'yml',
]);

function extensionOf(path: string): string {
  return /\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
}

/** Text einer Datei; `null` bei Binärdaten und anderen Zeichensätzen als UTF-8. */
function decode(data: Uint8Array): string | null {
  if (data.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
  } catch {
    return null;
  }
}

/**
 * Führt zwei Fassungen einer Datei zusammen, nach denselben Regeln wie beim Speichern: Text nach
 * Zeilen, Canvas nach Karten. Was sich nicht zusammenführen lässt, etwa PDFs und Bilder, behält die
 * eigene Fassung. `base` ist `null`, wenn beide Seiten die Datei neu angelegt haben.
 */
export function mergeContents(
  path: string,
  base: Uint8Array | null,
  mine: Uint8Array,
  theirs: Uint8Array,
): MergedContents {
  const same = (a: Uint8Array, b: Uint8Array) => Buffer.compare(a, b) === 0;
  if (same(mine, theirs)) return { data: mine, conflict: false };
  if (base && same(base, theirs)) return { data: mine, conflict: false };
  if (base && same(base, mine)) return { data: theirs, conflict: false };

  const extension = extensionOf(path);
  const texts = [base ?? new Uint8Array(), mine, theirs].map(decode);
  const [from, own, other] = texts;
  if (from == null || own == null || other == null || STRUCTURED.has(extension)) {
    return { data: mine, conflict: true };
  }
  if (extension === 'canvas') {
    try {
      const merged = mergeCanvas(parseCanvas(from), parseCanvas(own), parseCanvas(other));
      return { data: Buffer.from(serializeCanvas(merged.canvas)), conflict: merged.conflict };
    } catch {
      return { data: mine, conflict: true };
    }
  }
  const merged = mergeText(from, own, other);
  // Der Abgleich rechnet mit einfachen Zeilenenden; die Datei behält ihre.
  const text = own.includes('\r\n') ? merged.text.replace(/\n/g, '\r\n') : merged.text;
  return { data: Buffer.from(text), conflict: merged.conflict };
}
