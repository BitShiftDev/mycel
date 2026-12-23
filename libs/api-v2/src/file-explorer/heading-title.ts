import { avoidReservedName } from '@mycel/core';
import { getFrontMatterInfo } from '@mycel/markdown';

/** Höchstlänge eines Namens in Byte; die Endung `.md` kommt noch dazu. */
const MAX_BASENAME_BYTES = 255 - '.md'.length;

/** `# Titel`, optional mit schließenden `#` (ATX-Überschrift der Ebene 1). */
const FIRST_HEADING = /^ {0,3}#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;

/** Die erste Überschrift einer Notiz: ihre Zeile (ohne Zeilenende) im Text und ihr Titel. */
interface FirstHeading {
  readonly from: number;
  readonly to: number;
  readonly title: string;
}

function findFirstHeading(text: string): FirstHeading | null {
  const bom = text.startsWith('\uFEFF') ? 1 : 0;
  const info = getFrontMatterInfo(text.slice(bom));
  let start = bom + (info.exists ? info.contentStart : 0);
  while (start <= text.length) {
    const newline = text.indexOf('\n', start);
    const end = newline < 0 ? text.length : newline;
    const to = text[end - 1] === '\r' && end > start ? end - 1 : end;
    const line = text.slice(start, to);
    if (line.trim() !== '') {
      const match = FIRST_HEADING.exec(line);
      const title = match?.[1] ? stripMarkup(match[1]) : '';
      return title === '' ? null : { from: start, to, title };
    }
    if (newline < 0) break;
    start = newline + 1;
  }
  return null;
}

/**
 * Der Text der ersten Zeile, wenn sie eine Überschrift der Ebene 1 ist (`# Titel`). Frontmatter
 * und Leerzeilen davor zählen nicht; beginnt der Text mit etwas anderem, gibt es keinen Titel.
 * Einfache Auszeichnung (Links, Fett, Hervorhebung, Code) fällt weg, damit der Name lesbar bleibt.
 */
export function firstHeadingText(text: string): string | null {
  return findFirstHeading(text)?.title ?? null;
}

/**
 * Setzt den Titel der ersten Überschrift (`# Titel`); der Rest des Texts bleibt unberührt.
 * Gibt `null` zurück, wenn die Notiz keine hat: Mycel legt keine an.
 */
export function replaceFirstHeading(text: string, title: string): string | null {
  const heading = findFirstHeading(text);
  if (!heading) return null;
  return `${text.slice(0, heading.from)}# ${title}${text.slice(heading.to)}`;
}

function stripMarkup(title: string): string {
  return title
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|~~|==|`)/g, '')
    .trim();
}

/**
 * Dateiname (ohne Endung) für einen Titel: Zeichen, die in Namen nicht gehen, fallen weg
 * (`/ \ :` werden zu `-`, weil sie meist trennen: „Plan: Teil 1“). `null`, wenn nichts übrig bleibt.
 * Das Ergebnis besteht die Namensprüfung des Dateibaums.
 */
export function fileNameForTitle(title: string): string | null {
  let name = title
    .replace(/\s*[\\/:]\s*/g, ' - ')
    .replace(/[*?"<>|#^[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .trimStart();
  const encoder = new TextEncoder();
  while (encoder.encode(name).length > MAX_BASENAME_BYTES) {
    name = [...name].slice(0, -1).join('');
  }
  name = name.replace(/[. ]+$/, '');
  return name === '' ? null : avoidReservedName(name);
}

/** Der Dateiname, den die erste Überschrift der Notiz vorgibt; `null` ohne brauchbare Überschrift. */
export function headingFileName(text: string): string | null {
  const title = firstHeadingText(text);
  return title === null ? null : fileNameForTitle(title);
}
