import { isHiddenPath, mergeText } from '@mycel/core';
import { sameCalendar } from '@mycel/core/calendar';
import { mergeCanvas, parseCanvas, serializeCanvas } from '@mycel/core/canvas';
import { mergeJson, restoreLineEndings } from '@mycel/core/merge';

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

function isSameCalendar(a: string, b: string): boolean {
  try {
    return sameCalendar(a, b);
  } catch {
    // Mindestens eine Datei ist beschädigt.
    return false;
  }
}

/** Einstellungen nach Schlüsseln; `null`, wenn eine Fassung kein gültiges JSON ist. */
function mergeSettings(from: string, own: string, other: string): MergedContents | null {
  const parse = (text: string): unknown => JSON.parse(text.replace(/^\uFEFF/, ''));
  try {
    const { value, conflict } = mergeJson(
      from === '' ? undefined : parse(from),
      parse(own),
      parse(other),
    );
    const indent = /^[[{]\s*?\n([ \t]+)/.exec(own.replace(/\r/g, ''))?.[1];
    const end = /\s*$/.exec(own)?.[0] ?? '';
    const text = restoreLineEndings(JSON.stringify(value, null, indent) + end, own);
    return { data: Buffer.from(text), conflict };
  } catch {
    return null;
  }
}

/**
 * Führt zwei Fassungen einer Datei zusammen, nach denselben Regeln wie beim Speichern: Text nach
 * Zeilen, Canvas nach Karten, Einstellungen nach Schlüsseln. Bei Kalendern zählt nur, ob sich an den
 * Terminen etwas geändert hat. Was sich nicht zusammenführen lässt, etwa PDFs und Bilder, behält die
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
  if (extension === 'ics' && own != null && other != null) {
    // Zwei Geräte, die dasselbe Abo abrufen, bekommen dieselben Termine mit anderem Zeitstempel.
    if (isSameCalendar(own, other)) return { data: mine, conflict: false };
    if (base && from != null) {
      if (isSameCalendar(from, other)) return { data: mine, conflict: false };
      if (isSameCalendar(from, own)) return { data: theirs, conflict: false };
    }
  }
  // Nur in `.mycel/` und `.obsidian/` steht fest, dass JSON Einstellungen je Schlüssel enthält.
  if (extension === 'json' && isHiddenPath(path) && from != null && own != null && other != null) {
    return mergeSettings(from, own, other) ?? { data: mine, conflict: true };
  }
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
  const text = restoreLineEndings(merged.text, own);
  return { data: Buffer.from(text), conflict: merged.conflict };
}
