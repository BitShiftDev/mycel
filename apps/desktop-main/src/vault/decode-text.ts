/** Die Startmarke, mit der ältere Windows-Programme UTF-8 kennzeichnen. */
const UTF8_MARK = Buffer.from([0xef, 0xbb, 0xbf]);

/**
 * Zeichen von Windows-1252 für die Bytes 0x80 bis 0x9F; alle anderen Bytes stehen wie in Latin-1 für
 * das Zeichen gleicher Nummer. Unbelegte Bytes bleiben Steuerzeichen, wie es Browser halten.
 */
// check:texts Daten: eine Zeichentabelle.
const WINDOWS_1252 =
  '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f' +
  '\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';

export function hasUtf8Mark(data: Uint8Array): boolean {
  return UTF8_MARK.every((byte, index) => data[index] === byte);
}

export function withUtf8Mark(text: string): string {
  return text.startsWith('\uFEFF') ? text : `\uFEFF${text}`;
}

/**
 * Text einer Datei, ohne Startmarke. Was kein gültiges UTF-8 ist, zählt als Windows-1252, der
 * häufigsten alten Kodierung, die Latin-1 einschließt. Das gilt je Byte: Steckt in einer Notiz in
 * UTF-8 ein einzelnes fremdes Zeichen, bleiben die übrigen Umlaute richtig.
 */
export function decodeText(data: Buffer): string {
  if (hasUtf8Mark(data)) return decodeUtf8(data.subarray(UTF8_MARK.length));
  if (data.length % 2 === 0) {
    if (data[0] === 0xff && data[1] === 0xfe) return data.toString('utf16le', 2);
    if (data[0] === 0xfe && data[1] === 0xff) {
      return Buffer.from(data.subarray(2)).swap16().toString('utf16le');
    }
  }
  return decodeUtf8(data);
}

function decodeUtf8(data: Buffer): string {
  const text = data.toString('utf8');
  // Node ersetzt ungültige Bytes durch U+FFFD; das Zeichen kann aber auch wirklich dastehen.
  if (!text.includes('\uFFFD')) return text;
  const parts: string[] = [];
  let start = 0;
  let position = 0;
  while (position < data.length) {
    const length = sequenceLength(data, position);
    if (length > 0) {
      position += length;
      continue;
    }
    const byte = data[position]!;
    parts.push(
      data.toString('utf8', start, position),
      byte < 0xa0 ? WINDOWS_1252.charAt(byte - 0x80) : String.fromCharCode(byte),
    );
    start = ++position;
  }
  parts.push(data.toString('utf8', start));
  return parts.join('');
}

/** Länge des gültigen UTF-8-Zeichens an dieser Stelle; 0, wenn dort keines steht. */
function sequenceLength(data: Buffer, position: number): number {
  const lead = data[position]!;
  if (lead < 0x80) return 1;
  const length = lead >= 0xc2 && lead <= 0xdf ? 2 : lead >= 0xe0 && lead <= 0xef ? 3 : 4;
  if (lead < 0xc2 || lead > 0xf4 || position + length > data.length) return 0;
  for (let index = 1; index < length; index++) {
    if ((data[position + index]! & 0xc0) !== 0x80) return 0;
  }
  const second = data[position + 1]!;
  // Zu lange Schreibweisen, Ersatzzeichen (U+D800 bis U+DFFF) und Werte über U+10FFFF.
  if (lead === 0xe0 && second < 0xa0) return 0;
  if (lead === 0xed && second > 0x9f) return 0;
  if (lead === 0xf0 && second < 0x90) return 0;
  if (lead === 0xf4 && second > 0x8f) return 0;
  return length;
}
