/**
 * Werte aus dem Vault: Eigenschaften der Frontmatter (`note.…`) und Datei-Eigenschaften
 * (`file.…`), beide aus dem Index (Bauplan 5, P5; öffentliche Hilfe zur Bases-Syntax).
 */
import type { CachedMetadata } from '../metadata/cached-metadata';
import {
  getAllTags,
  parseFrontMatterEntry,
  parseFrontMatterTags,
} from '../metadata/frontmatter-values';
import type { PropertyType } from '../properties/property-types';
import type { VaultFile } from '../vault/vault-entry';
import { BasesDate, parseBasesDate } from './dates';
import {
  BasesFile,
  BasesLink,
  BasesTag,
  BasesUrl,
  createObject,
  type BasesEnvironment,
  type BasesValue,
} from './values';

const WIKI_LINK = /^!?\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]$/;
const URL_TEXT = /^[a-z][a-z0-9+.-]*:\/\/\S+$/i;

/** `[[Ziel|Anzeige]]` als Link, sonst `null`. */
export function parseWikiLink(text: string, sourcePath: string): BasesLink | null {
  const match = WIKI_LINK.exec(text.trim());
  return match ? new BasesLink(match[1]!.trim(), sourcePath, match[2]?.trim() || null) : null;
}

export function isUrlText(text: string): boolean {
  return URL_TEXT.test(text);
}

function convertText(text: string, sourcePath: string, type: PropertyType | null): BasesValue {
  if (type === 'number' && text.trim() !== '' && Number.isFinite(Number(text))) return Number(text);
  if (type === 'checkbox' && (text === 'true' || text === 'false')) return text === 'true';
  const link = parseWikiLink(text, sourcePath);
  if (link) return link;
  if (isUrlText(text)) return new BasesUrl(text);
  if (type !== 'text') {
    const date = parseBasesDate(text);
    if (date) return date;
  }
  return text;
}

/**
 * Ein Wert aus der Frontmatter. `type` ist der festgelegte Typ der Eigenschaft; ohne ihn werden
 * Links, Adressen und Daten an ihrer Schreibweise erkannt.
 */
export function frontMatterValue(
  raw: unknown,
  sourcePath: string,
  type: PropertyType | null = null,
): BasesValue {
  switch (typeof raw) {
    case 'string':
      return convertText(raw, sourcePath, type);
    case 'number':
    case 'boolean':
      return raw;
    case 'object':
      if (raw === null) return null;
      if (raw instanceof Date) return new BasesDate(raw.getTime(), true);
      if (Array.isArray(raw)) {
        return raw.map((item) => frontMatterValue(item, sourcePath, null));
      }
      return createObject(
        Object.entries(raw).map(([key, value]) => [key, frontMatterValue(value, sourcePath)]),
      );
    default:
      return null;
  }
}

const TAG_PROPERTY = /^tags?$/i;

/** `note.<name>`: Eigenschaft der Notiz, ohne Rücksicht auf Groß- und Kleinschreibung. */
export function noteProperty(file: VaultFile, name: string, env: BasesEnvironment): BasesValue {
  const frontmatter = env.metadataCache.getFileCache(file)?.frontmatter;
  if (TAG_PROPERTY.test(name)) {
    const tags = parseFrontMatterTags(frontmatter);
    return tags ? tags.map((tag) => new BasesTag(tag.slice(1))) : null;
  }
  const raw = parseFrontMatterEntry(frontmatter, name);
  return frontMatterValue(raw, file.path, env.propertyType?.(name) ?? null);
}

function noteProperties(file: VaultFile, env: BasesEnvironment): BasesValue {
  const frontmatter = env.metadataCache.getFileCache(file)?.frontmatter ?? {};
  return createObject(Object.keys(frontmatter).map((key) => [key, noteProperty(file, key, env)]));
}

/** Alle Tags der Datei ohne Doppelte, aus Frontmatter und Text. */
export function fileTags(cache: CachedMetadata | null): BasesTag[] {
  const found = new Map<string, BasesTag>();
  for (const tag of (cache && getAllTags(cache)) || []) {
    const name = tag.replace(/^#/, '');
    if (!found.has(name.toLowerCase())) found.set(name.toLowerCase(), new BasesTag(name));
  }
  return [...found.values()];
}

function linksOf(
  file: VaultFile,
  references: readonly { link: string; displayText?: string }[],
): BasesLink[] {
  return references.map(
    ({ link, displayText }) =>
      new BasesLink(link, file.path, displayText && displayText !== link ? displayText : null),
  );
}

type FileField = (file: VaultFile, env: BasesEnvironment) => BasesValue;

const FILE_FIELDS: Readonly<Record<string, FileField>> = {
  name: (file) => file.name,
  basename: (file) => file.basename,
  path: (file) => file.path,
  folder: (file) => file.parent?.path ?? '/',
  ext: (file) => file.extension,
  size: (file) => file.stat.size,
  ctime: (file) => new BasesDate(file.stat.ctime, true),
  mtime: (file) => new BasesDate(file.stat.mtime, true),
  file: (file) => new BasesFile(file),
  properties: noteProperties,
  tags: (file, env) => fileTags(env.metadataCache.getFileCache(file)),
  links: (file, env) => {
    const cache = env.metadataCache.getFileCache(file);
    return linksOf(file, [...(cache?.frontmatterLinks ?? []), ...(cache?.links ?? [])]);
  },
  embeds: (file, env) => linksOf(file, env.metadataCache.getFileCache(file)?.embeds ?? []),
  backlinks: (file, env) =>
    [...env.metadataCache.getBacklinksForFile(file).keys()].flatMap((path) => {
      const source = env.vault.getFile(path);
      return source ? [new BasesFile(source)] : [];
    }),
};

/** Namen aller Datei-Eigenschaften, in der Reihenfolge, in der Auswahlen sie anbieten. */
export const FILE_PROPERTY_NAMES: readonly string[] = [
  'name',
  'basename',
  'path',
  'folder',
  'ext',
  'size',
  'ctime',
  'mtime',
  'tags',
  'links',
  'embeds',
  'backlinks',
];

/** `file.<name>`; `undefined`, wenn es diese Datei-Eigenschaft nicht gibt. */
export function fileField(
  file: VaultFile,
  name: string,
  env: BasesEnvironment,
): BasesValue | undefined {
  return Object.hasOwn(FILE_FIELDS, name) ? FILE_FIELDS[name]!(file, env) : undefined;
}
