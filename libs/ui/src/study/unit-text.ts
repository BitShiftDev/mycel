import { parseLinktext } from '@mycel/api-v2';

/** Ein Stück aus dem Text einer Einheit: einfacher Text oder ein Link zum Anklicken. */
export interface UnitPart {
  readonly text: string;
  /** Ziel eines Wikilinks, etwa `Lernzettel#Teil 2`. */
  readonly link: string | null;
}

const LINK = /!?\[\[([^\]|]+)(?:\|([^\]]*))?\]\]|!?\[([^\]]*)\]\([^)]*\)/g;

function plain(text: string): string {
  return text.replace(/\*\*|==|~~|`/g, '');
}

/** Zerlegt den Inhalt einer Einheit, damit ihre Links anklickbar bleiben. */
export function unitParts(content: string): UnitPart[] {
  const parts: UnitPart[] = [];
  const add = (text: string, link: string | null) => {
    if (text !== '') parts.push({ text, link });
  };
  let end = 0;
  for (const match of content.matchAll(LINK)) {
    const [source, target, alias, label] = match;
    add(plain(content.slice(end, match.index)), null);
    if (target === undefined) add(label ?? '', null);
    else add(alias?.trim() || parseLinktext(target).path || target, target.trim());
    end = match.index + source.length;
  }
  add(plain(content.slice(end)), null);
  return parts;
}
