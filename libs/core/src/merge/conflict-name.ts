import { CONFLICT_WORD, t } from '@mycel/i18n';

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
  return [...clean].slice(0, MAX_DEVICE_LENGTH).join('').trim() || t('git.thisDevice');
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
  const suffix = ` (${CONFLICT_WORD}, ${cleanDevice(device)}, ${isoDay(date)})`;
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

/** Was der Name einer Konfliktkopie verrät, siehe {@link conflictPath}. */
export interface ConflictName {
  /** Pfad der Datei, zu der die Kopie gehört; bei gekürzten Namen gibt es sie nicht. */
  readonly original: string;
  readonly device: string;
  /** Tag, an dem die Kopie entstand, als `JJJJ-MM-TT`. */
  readonly day: string;
}

const CONFLICT_NAME = new RegExp(
  String.raw`^(.+) \(${CONFLICT_WORD}, (.+), (\d{4}-\d{2}-\d{2})\)(?: \d+)?(\.[^.]*)?$`,
);

/**
 * Ob eine Datei nur die andere Fassung einer vorhandenen ist. Wo Mycel Aufgaben, Termine oder
 * Unterlagen sammelt, zählt sie nicht mit, sonst stünde dort alles doppelt.
 */
export function isConflictCopy(file: { readonly path: string }): boolean {
  return parseConflictPath(file.path) !== null;
}

/** Umkehrung von {@link conflictPath}; `null`, wenn die Datei keine Konfliktkopie ist. */
export function parseConflictPath(path: string): ConflictName | null {
  const slash = path.lastIndexOf('/') + 1;
  const [, stem, device, day, extension = ''] = CONFLICT_NAME.exec(path.slice(slash)) ?? [];
  if (stem === undefined || device === undefined || day === undefined) return null;
  return { original: `${path.slice(0, slash)}${stem}${extension}`, device, day };
}
