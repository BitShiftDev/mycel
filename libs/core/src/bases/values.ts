/**
 * Werte in Bases (Bauplan 5, P5). Wahrheitswerte, Zahlen, Texte, Listen, Objekte und `null` sind
 * gewöhnliche JavaScript-Werte; alles mit eigener Darstellung hat eine Klasse. Die
 * Kompatibilitätsschicht bildet später die `Value`-Klassen aus `obsidian.d.ts` darauf ab.
 */
import { textComparer } from '@mycel/i18n';
import type { MetadataCache } from '../metadata/metadata-cache';
import type { PropertyType } from '../properties/property-types';
import type { Vault } from '../vault/vault';
import { VaultFile } from '../vault/vault-entry';
import { BasesDate, BasesDuration, describeDuration, parseBasesDate } from './dates';

/** Was eine Abfrage von außen braucht; der Kern kennt weder Uhr noch Datumsformate. */
export interface BasesEnvironment {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  /** Festgelegter Typ einer Eigenschaft (`types.json`), sonst `null`. */
  propertyType?(name: string): PropertyType | null;
  now(): Date;
  random(): number;
  /** Datum im Format von Moment.js, wie `date.format()`. */
  formatDate(date: Date, format: string): string;
}

export class BasesLink {
  constructor(
    /** Link-Ziel wie zwischen `[[ ]]`, auch mit `#Abschnitt`. */
    readonly target: string,
    /** Notiz, von der aus der Link gilt. */
    readonly sourcePath: string,
    readonly display: BasesValue = null,
  ) {}
}

export class BasesUrl {
  constructor(
    readonly url: string,
    readonly display: BasesValue = null,
  ) {}
}

export class BasesFile {
  constructor(readonly file: VaultFile) {}
}

/** `this`: die Datei, in der die Base steht; ihre Eigenschaften sind direkt erreichbar. */
export class BasesThis extends BasesFile {}

export class BasesTag {
  constructor(
    /** Ohne führende Raute. */
    readonly name: string,
  ) {}
}

export class BasesIcon {
  constructor(readonly name: string) {}
}

export class BasesImage {
  constructor(readonly source: VaultFile | string) {}
}

export class BasesHtml {
  constructor(readonly html: string) {}
}

/** Ein Wert, der sich nicht berechnen ließ; die Ansicht zeigt die Meldung. */
export class BasesError {
  constructor(readonly message: string) {}
}

export type BasesValue =
  | null
  | boolean
  | number
  | string
  | BasesDate
  | BasesDuration
  | BasesLink
  | BasesUrl
  | BasesFile
  | BasesTag
  | BasesIcon
  | BasesImage
  | BasesHtml
  | BasesError
  | RegExp
  | readonly BasesValue[]
  | BasesObject;

export interface BasesObject {
  readonly [key: string]: BasesValue;
}

/** Fehler beim Auswerten eines Ausdrucks, mit Meldung für den Nutzer. */
export class BasesEvaluationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BasesEvaluationError';
  }
}

export function isList(value: BasesValue): value is readonly BasesValue[] {
  return Array.isArray(value);
}

export function isObject(value: BasesValue): value is BasesObject {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === null;
}

/** Objekt ohne Prototyp, damit Namen wie `constructor` gewöhnliche Schlüssel sind. */
export function createObject(entries: Iterable<readonly [string, BasesValue]>): BasesObject {
  const object = Object.create(null) as Record<string, BasesValue>;
  for (const [key, value] of entries) object[key] = value;
  return object;
}

/** Name des Typs, wie ihn `isType()` vergleicht. */
export function typeName(value: BasesValue): string {
  if (value === null) return 'null';
  if (typeof value !== 'object') return typeof value;
  if (isList(value)) return 'list';
  if (value instanceof BasesDate) return 'date';
  if (value instanceof BasesDuration) return 'duration';
  if (value instanceof BasesLink) return 'link';
  if (value instanceof BasesUrl) return 'url';
  if (value instanceof BasesFile) return 'file';
  if (value instanceof BasesTag) return 'tag';
  if (value instanceof BasesIcon) return 'icon';
  if (value instanceof BasesImage) return 'image';
  if (value instanceof BasesHtml) return 'html';
  if (value instanceof BasesError) return 'error';
  if (value instanceof RegExp) return 'regexp';
  return 'object';
}

/** Wie in JavaScript: `null`, `false`, `0`, `NaN` und leerer Text sind falsch. */
export function isTruthy(value: BasesValue): boolean {
  if (value instanceof BasesError) return false;
  if (value instanceof BasesDuration) return value.total !== 0;
  return Boolean(value);
}

/** Ob ein Wert „nichts“ ist: fehlt, leerer Text, leere Liste oder leeres Objekt. */
export function isEmptyValue(value: BasesValue): boolean {
  if (value === null || value === '') return true;
  if (isList(value)) return value.length === 0;
  return isObject(value) && Object.keys(value).length === 0;
}

/** Zahlen ohne die Reste der Gleitkommarechnung (`0.1 + 0.2`). */
function numberText(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(12)));
}

export function defaultDateFormat(date: BasesDate): string {
  return date.hasTime ? 'YYYY-MM-DD HH:mm' : 'YYYY-MM-DD';
}

/** Der Wert als Text, wie er in einer Zelle steht. */
export function valueToText(value: BasesValue, env: BasesEnvironment): string {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return numberText(value);
  if (typeof value === 'boolean') return String(value);
  if (isList(value)) return value.map((item) => valueToText(item, env)).join(', ');
  if (value instanceof BasesDate) return env.formatDate(value.toDate(), defaultDateFormat(value));
  if (value instanceof BasesDuration) return describeDuration(value);
  if (value instanceof BasesLink) {
    return value.display === null ? value.target : valueToText(value.display, env);
  }
  if (value instanceof BasesUrl) {
    return value.display === null ? value.url : valueToText(value.display, env);
  }
  if (value instanceof BasesFile) return value.file.path;
  if (value instanceof BasesTag) return `#${value.name}`;
  if (value instanceof BasesIcon) return value.name;
  if (value instanceof BasesImage) {
    return value.source instanceof VaultFile ? value.source.path : value.source;
  }
  if (value instanceof BasesHtml) return value.html;
  if (value instanceof BasesError) return value.message;
  if (value instanceof RegExp) return String(value);
  return JSON.stringify(
    Object.fromEntries(Object.entries(value).map(([key, item]) => [key, valueToText(item, env)])),
  );
}

/** Die Datei, auf die ein Link zeigt, oder `null`. */
export function resolveLink(link: BasesLink, env: BasesEnvironment): VaultFile | null {
  const path = link.target.split('#')[0]!;
  if (path === '') return env.vault.getFile(link.sourcePath);
  return env.metadataCache.getFirstLinkpathDest(path, link.sourcePath);
}

function sameTag(tag: BasesTag, other: BasesValue): boolean {
  const name = other instanceof BasesTag ? other.name : typeof other === 'string' ? other : null;
  return name !== null && name.replace(/^#/, '').toLowerCase() === tag.name.toLowerCase();
}

/** `==`: Links sind gleich, wenn sie auf dieselbe Datei zeigen, ohne Ziel bei gleichem Text. */
export function valuesEqual(a: BasesValue, b: BasesValue, env: BasesEnvironment): boolean {
  if (a === null || b === null) return a === b;
  if (a instanceof BasesTag) return sameTag(a, b);
  if (b instanceof BasesTag) return sameTag(b, a);
  if (a instanceof BasesLink || b instanceof BasesLink) {
    const link = a instanceof BasesLink ? a : (b as BasesLink);
    const other = link === a ? b : a;
    const file = resolveLink(link, env);
    if (other instanceof BasesFile) return file === other.file;
    if (!(other instanceof BasesLink)) return false;
    const otherFile = resolveLink(other, env);
    return file || otherFile ? file === otherFile : link.target === other.target;
  }
  if (a instanceof BasesFile) return b instanceof BasesFile && a.file === b.file;
  if (a instanceof BasesDate || b instanceof BasesDate) {
    const date = (value: BasesValue) =>
      value instanceof BasesDate ? value : typeof value === 'string' ? parseBasesDate(value) : null;
    return date(a) !== null && date(a)!.time === date(b)?.time;
  }
  if (a instanceof BasesDuration) return b instanceof BasesDuration && a.total === b.total;
  if (a instanceof BasesUrl) return b instanceof BasesUrl ? a.url === b.url : a.url === b;
  if (b instanceof BasesUrl) return b.url === a;
  if (isList(a)) {
    return (
      isList(b) && a.length === b.length && a.every((item, i) => valuesEqual(item, b[i]!, env))
    );
  }
  if (isObject(a)) {
    if (!isObject(b)) return false;
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && valuesEqual(a[key]!, b[key]!, env))
    );
  }
  return a === b;
}

/** Erst beim ersten Vergleich: Beim Laden des Moduls steht die Sprache womöglich noch nicht fest. */
let compareTexts: ReturnType<typeof textComparer> | null = null;

/** Zahl hinter einem Wert, nach der er sich ordnen lässt. */
function ordinal(value: BasesValue): number | null {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return Number(value);
  if (value instanceof BasesDate) return value.time;
  if (value instanceof BasesDuration) return value.total;
  return null;
}

/** Ordnung zum Sortieren: Zahlen und Daten nach Größe, alles andere alphabetisch. */
export function compareValues(a: BasesValue, b: BasesValue, env: BasesEnvironment): number {
  const left = ordinal(a);
  const right = ordinal(b);
  if (left !== null && right !== null) return left - right;
  // Zahlen vor Texten, damit gemischte Spalten eine feste Ordnung haben.
  if (left !== null) return -1;
  if (right !== null) return 1;
  compareTexts ??= textComparer();
  return compareTexts(sortText(a, env), sortText(b, env));
}

function sortText(value: BasesValue, env: BasesEnvironment): string {
  return value instanceof BasesFile ? value.file.name : valueToText(value, env);
}
