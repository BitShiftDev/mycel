/** Ohne Angabe des Geräts, etwa in Tests. */
const UNKNOWN_DEVICE = 'dieses Gerät';
/** Dateisysteme erlauben meist 255 Byte je Name; der Rest bleibt für einen Zähler frei. */
const MAX_NAME_BYTES = 240;
const MAX_DEVICE_LENGTH = 40;

const byteLength = (text: string) => new TextEncoder().encode(text).byteLength;

/** Gerätename ohne Zeichen, die Dateinamen oder Wikilinks stören. */
function cleanDevice(name: string): string {
  const clean = name
    .replace(/[\u0000-\u001f\\/:*?"<>|#^[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...clean].slice(0, MAX_DEVICE_LENGTH).join('').trim() || UNKNOWN_DEVICE;
}

function isoDay(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/**
 * Pfad der Konfliktkopie neben der Datei: „Notiz (Konflikt, Laptop, 2026-12-22).md“. Ab dem
 * zweiten Versuch kommt eine Nummer dazu. Zu lange Namen werden gekürzt, sonst ließe sich die
 * Kopie nicht anlegen.
 */
export function conflictPath(path: string, device: string, date: Date, attempt = 1): string {
  const slash = path.lastIndexOf('/') + 1;
  const name = path.slice(slash);
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 ? name.slice(dot) : '';
  const suffix = ` (Konflikt, ${cleanDevice(device)}, ${isoDay(date)})`;
  const characters = [...(dot > 0 ? name.slice(0, dot) : name)];
  while (
    characters.length > 1 &&
    byteLength(characters.join('') + suffix + extension) > MAX_NAME_BYTES
  ) {
    characters.pop();
  }
  const counter = attempt > 1 ? ` ${attempt}` : '';
  return `${path.slice(0, slash)}${characters.join('')}${suffix}${counter}${extension}`;
}
