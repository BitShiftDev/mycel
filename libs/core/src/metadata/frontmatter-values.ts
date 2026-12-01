import type { CachedMetadata, FrontMatterCache } from './cached-metadata';

/** Trennt Einträge in Frontmatter-Texten wie `tags: a, b c`. */
const LIST_SEPARATOR = /[,\s]+/;

/**
 * Liest einen Frontmatter-Eintrag ohne Rücksicht auf Groß- und Kleinschreibung des Schlüssels.
 * Ein regulärer Ausdruck prüft gegen jeden Schlüssel; der erste Treffer gilt.
 */
export function parseFrontMatterEntry(
  frontmatter: FrontMatterCache | null | undefined,
  key: string | RegExp,
): unknown {
  if (!frontmatter) return null;
  const matches = (name: string) =>
    typeof key === 'string' ? name.toLowerCase() === key.toLowerCase() : key.test(name);
  for (const [name, value] of Object.entries(frontmatter)) {
    if (matches(name) && value !== null && value !== undefined) return value;
  }
  return null;
}

/**
 * Liest einen Eintrag als Liste von Texten. Ein einzelner Text wird an Kommas getrennt, eine
 * YAML-Liste bleibt, wie sie ist; leere Einträge fallen weg. `splitSpaces` trennt zusätzlich an
 * Leerraum, wie es Tags erlauben.
 */
export function parseFrontMatterStringArray(
  frontmatter: FrontMatterCache | null | undefined,
  key: string | RegExp,
  splitSpaces = false,
): string[] | null {
  const value = parseFrontMatterEntry(frontmatter, key);
  if (value === null) return null;
  const separator = splitSpaces ? LIST_SEPARATOR : /,/;
  const items = (Array.isArray(value) ? value : [value]).flatMap((item) =>
    typeof item === 'string' || typeof item === 'number' ? String(item).split(separator) : [],
  );
  const result = items.map((item) => item.trim()).filter((item) => item !== '');
  return result.length > 0 ? result : null;
}

/** Tags aus `tags` oder `tag`, jeweils mit führender Raute. */
export function parseFrontMatterTags(
  frontmatter: FrontMatterCache | null | undefined,
): string[] | null {
  const tags = parseFrontMatterStringArray(frontmatter, /^tags?$/i, true);
  return tags?.map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)) ?? null;
}

/** Alternative Namen aus `aliases` oder `alias`. */
export function parseFrontMatterAliases(
  frontmatter: FrontMatterCache | null | undefined,
): string[] | null {
  return parseFrontMatterStringArray(frontmatter, /^alias(es)?$/i);
}

/** Alle Tags einer Notiz: zuerst aus der Frontmatter, dann aus dem Text, jeweils mit Raute. */
export function getAllTags(cache: CachedMetadata): string[] | null {
  const tags = [
    ...(parseFrontMatterTags(cache.frontmatter) ?? []),
    ...(cache.tags ?? []).map((tag) => tag.tag),
  ];
  return tags.length > 0 ? tags : null;
}
