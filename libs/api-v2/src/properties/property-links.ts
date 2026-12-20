/** Ein Stück eines Eigenschaftswerts: Text oder ein Wiki-Link. */
export type PropertyTextPart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'link'; readonly linktext: string; readonly display: string };

// `[[Ziel]]`, `[[Ziel|Anzeige]]`, auch als Einbettung `![[…]]`; Klammern im Ziel gibt es nicht.
const WIKI_LINK = /!?\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]/g;

/** Anzeige ohne Alias wie in der Leseansicht: `Notiz#Abschnitt` → `Notiz > Abschnitt`. */
function linkDisplay(linktext: string): string {
  return linktext
    .split('#')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join(' > ');
}

/**
 * Teilt einen Textwert in Text und Wiki-Links, damit der Eigenschaften-Editor Links ohne
 * Klammern und anklickbar zeigt (Bauplan 5, P4: Properties). Ohne Link kommt `null`: Dann bleibt
 * es beim schlichten Eingabefeld.
 */
export function splitPropertyLinks(text: string): PropertyTextPart[] | null {
  const parts: PropertyTextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(WIKI_LINK)) {
    const linktext = match[1]!.trim();
    if (linktext === '') continue;
    if (match.index > last) parts.push({ kind: 'text', text: text.slice(last, match.index) });
    const alias = match[2]?.trim();
    parts.push({ kind: 'link', linktext, display: alias || linkDisplay(linktext) || linktext });
    last = match.index + match[0].length;
  }
  if (parts.length === 0) return null;
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return parts;
}
