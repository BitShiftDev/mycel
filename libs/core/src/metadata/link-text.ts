/**
 * Zerlegt den Text eines Wiki-Links (ohne Klammern und Alias) in Dateiteil und Unterpfad:
 * `Notiz#Abschnitt` → `Notiz` und `#Abschnitt`, `Notiz#^block` → `Notiz` und `#^block`.
 * Der Unterpfad behält seine Raute, damit Abschnitte und Blöcke unterscheidbar bleiben
 * (`parseLinktext` in `obsidian.d.ts`).
 */
export function parseLinktext(linktext: string): { path: string; subpath: string } {
  const hash = linktext.indexOf('#');
  if (hash < 0) return { path: linktext.trim(), subpath: '' };
  return { path: linktext.slice(0, hash).trim(), subpath: linktext.slice(hash) };
}

/** Nur der Dateiteil eines Link-Texts: `Notiz#Abschnitt` → `Notiz`. */
export function getLinkpath(linktext: string): string {
  return parseLinktext(linktext).path;
}

/** Zeichen, die in Überschriften beim Verlinken stören (`stripHeading` in `obsidian.d.ts`). */
const HEADING_NOISE = /[!"#$%&()*+,.:;<=>?@^`{|}~/[\]\\\r\n]/g;

/**
 * Vereinfacht eine Überschrift für den Vergleich mit dem Abschnitt eines Links: störende
 * Satzzeichen werden zu Leerraum, mehrfacher Leerraum zu einem.
 */
export function stripHeading(heading: string): string {
  return heading.replace(HEADING_NOISE, ' ').replace(/\s+/g, ' ').trim();
}

/** Zeichenfolgen, die einen Wiki-Link auf eine Überschrift zerbrechen (`stripHeadingForLink`). */
const LINK_BREAKERS = /[:#|^\\\r\n]|%%|\[\[|\]\]/g;

/**
 * Macht eine Überschrift linkfähig: Was das Ziel eines Wiki-Links beenden oder umdeuten würde
 * (Doppelpunkt, Raute, senkrechter Strich, Zirkumflex, Backslash, Zeilenumbruch, `%%`, `[[` und
 * `]]`), wird zu Leerraum, mehrfacher Leerraum zu einem. Andere Satzzeichen bleiben, anders als
 * bei {@link stripHeading}.
 */
export function stripHeadingForLink(heading: string): string {
  return heading.replace(LINK_BREAKERS, ' ').replace(/\s+/g, ' ').trim();
}
