import type { FrontMatterCache } from '../metadata/cached-metadata';

/**
 * Typ einer Eigenschaft im Frontmatter (Bauplan 5, P4: Properties). Die Namen sind Schnittstelle:
 * Sie stehen in `.obsidian/types.json`, und Plugins lesen sie über `app.metadataTypeManager`.
 * Plugins dürfen eigene Typen anmelden, deshalb bleibt der Typ für weitere Texte offen.
 */
export type PropertyType =
  | 'text'
  | 'multitext'
  | 'number'
  | 'checkbox'
  | 'date'
  | 'datetime'
  | 'aliases'
  | 'tags'
  | (string & {});

/** Die eingebauten Typen in der Reihenfolge, in der die Typauswahl sie anbietet. */
export const BUILTIN_PROPERTY_TYPES: readonly PropertyType[] = [
  'text',
  'multitext',
  'number',
  'checkbox',
  'date',
  'datetime',
];

/**
 * Eigenschaften mit festem Typ, weil Index und Leseansicht sie auswerten (Bauplan 7,
 * Vault-Format: `aliases`, `tags`, `cssclasses`). Der Nutzer kann ihren Typ nicht ändern.
 */
export const RESERVED_PROPERTY_TYPES: Readonly<Record<string, PropertyType>> = {
  aliases: 'aliases',
  alias: 'aliases',
  tags: 'tags',
  tag: 'tags',
  cssclasses: 'multitext',
  cssclass: 'multitext',
};

/** Typen, deren Wert eine Liste von Texten ist. */
const LIST_TYPES = new Set<PropertyType>(['multitext', 'tags', 'aliases']);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2}(?:\.\d+)?)?/;

/** Fester Typ einer reservierten Eigenschaft oder `null`. */
export function reservedPropertyType(name: string): PropertyType | null {
  return RESERVED_PROPERTY_TYPES[name.toLowerCase()] ?? null;
}

/** Ob Werte dieses Typs Listen von Texten sind (`multitext`, `tags`, `aliases`). */
export function isListPropertyType(type: PropertyType): boolean {
  return LIST_TYPES.has(type);
}

/**
 * Typ, den ein Wert nahelegt, wenn keiner festgelegt ist. Leere Werte (`null`) sagen nichts und
 * ergeben `null`; der Aufrufer nimmt dann einen anderen Wert derselben Eigenschaft oder `text`.
 */
export function inferPropertyType(name: string, value: unknown): PropertyType | null {
  const reserved = reservedPropertyType(name);
  if (reserved) return reserved;
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return 'multitext';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'checkbox';
  if (typeof value === 'string' && DATETIME.test(value)) return 'datetime';
  if (typeof value === 'string' && DATE.test(value)) return 'date';
  return 'text';
}

/** Eine Eigenschaft im Vault, wie die Übersicht „Alle Eigenschaften“ sie zeigt. */
export interface PropertyInfo {
  /** Name in der Schreibweise, in der er zuerst vorkam. */
  readonly name: string;
  readonly type: PropertyType;
  /** In wie vielen Notizen die Eigenschaft vorkommt; `0` für nur festgelegte Typen. */
  readonly count: number;
}

/**
 * Sammelt alle Eigenschaften aus den Frontmatter-Blöcken eines Vaults, ohne Rücksicht auf Groß-
 * und Kleinschreibung des Namens. Der Typ kommt aus `assignedType` (`types.json`), sonst aus dem
 * ersten Wert, der einen nahelegt. Festgelegte Typen ohne Vorkommen erscheinen mit `count: 0`,
 * damit die Auswahl im Editor sie anbietet.
 *
 * @returns nach Namen in Kleinbuchstaben.
 */
export function collectProperties(
  frontmatters: Iterable<FrontMatterCache | null | undefined>,
  assigned: ReadonlyMap<string, PropertyType> = new Map(),
): Map<string, PropertyInfo> {
  const found = new Map<string, { name: string; inferred: PropertyType | null; count: number }>();
  for (const frontmatter of frontmatters) {
    if (!frontmatter) continue;
    for (const [name, value] of Object.entries(frontmatter)) {
      const key = name.toLowerCase();
      const entry = found.get(key);
      if (entry) {
        entry.count++;
        entry.inferred ??= inferPropertyType(name, value);
      } else {
        found.set(key, { name, inferred: inferPropertyType(name, value), count: 1 });
      }
    }
  }
  const result = new Map<string, PropertyInfo>();
  for (const [key, { name, inferred, count }] of found) {
    const type = reservedPropertyType(key) ?? assigned.get(key) ?? inferred ?? 'text';
    result.set(key, { name, type, count });
  }
  for (const [key, type] of assigned) {
    if (!result.has(key)) result.set(key, { name: key, type, count: 0 });
  }
  return result;
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value as string | number | boolean);
}

/** Teilt einen Text an Kommas, wie ihn Listen in der Frontmatter oft enthalten (`a, b`). */
function listOf(value: unknown): string[] {
  const items = Array.isArray(value) ? value.map(textOf) : textOf(value).split(',');
  return items.map((item) => item.trim()).filter((item) => item !== '');
}

/**
 * Wandelt einen Wert in den Typ um, den der Nutzer gerade gewählt hat (Typauswahl im Editor).
 * Was sich nicht umwandeln lässt, wird leer (`null`), statt die Notiz mit einem falschen Wert zu
 * füllen; leere Listen werden ebenfalls `null`, wie ein leerer Eintrag `name:` im YAML.
 */
export function convertPropertyValue(value: unknown, type: PropertyType): unknown {
  if (isListPropertyType(type)) {
    const items = listOf(value);
    const list = type === 'tags' ? items.map((tag) => tag.replace(/^#/, '')) : items;
    return list.length > 0 ? list : null;
  }
  const single = Array.isArray(value) ? value[0] : value;
  const text = textOf(single).trim();
  switch (type) {
    case 'text':
      return Array.isArray(value) ? listOf(value).join(', ') || null : text || null;
    case 'number': {
      if (typeof single === 'number') return single;
      const number = text === '' ? NaN : Number(text);
      return Number.isFinite(number) ? number : null;
    }
    case 'checkbox':
      if (typeof single === 'boolean') return single;
      return text === 'true' ? true : text === 'false' ? false : null;
    case 'date': {
      const match = DATETIME.exec(text);
      if (match) return match[1];
      return DATE.test(text) ? text : null;
    }
    case 'datetime': {
      const match = DATETIME.exec(text);
      if (match) return `${match[1]}T${match[2]}${match[3] ?? ''}`;
      return DATE.test(text) ? `${text}T00:00` : null;
    }
    default:
      return single ?? null;
  }
}
