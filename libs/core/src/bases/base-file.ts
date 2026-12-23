import { t } from '@mycel/i18n';

/**
 * Aufbau einer `.base`-Datei, wie `BasesConfigFile` in `obsidian.d.ts` und die öffentliche Hilfe
 * zur Bases-Syntax ihn beschreiben (Bauplan 5, P5). Das YAML liest der Aufrufer; hier wird das
 * Ergebnis geprüft und vereinheitlicht. Unbekannte Schlüssel bleiben in der Datei, weil Mycel
 * nur einzelne Stellen zurückschreibt.
 */

export type BaseFilter =
  | string
  | { readonly and: readonly BaseFilter[] }
  | { readonly or: readonly BaseFilter[] }
  | { readonly not: readonly BaseFilter[] };

export interface BaseSort {
  /** Vollständige ID wie `note.age`. */
  readonly property: string;
  readonly direction: 'ASC' | 'DESC';
}

export interface BaseViewDefinition {
  readonly type: string;
  readonly name: string;
  readonly filters: BaseFilter | null;
  /** Gezeigte Eigenschaften als vollständige IDs; nie leer. */
  readonly order: readonly string[];
  readonly sort: readonly BaseSort[];
  readonly limit: number | null;
  readonly groupBy: BaseSort | null;
  /** Gezeigte Gruppen in dieser Reihenfolge; `null`: alle in der Ordnung von `groupBy`. */
  readonly groupOrder: readonly unknown[] | null;
  /** ID der Eigenschaft → Name der Zusammenfassung. */
  readonly summaries: ReadonlyMap<string, string>;
}

export interface BaseDefinition {
  readonly filters: BaseFilter | null;
  /** Name der Formel → Ausdruck. */
  readonly formulas: ReadonlyMap<string, string>;
  /** Eigene Zusammenfassungen: Name → Ausdruck über `values`. */
  readonly summaries: ReadonlyMap<string, string>;
  /** ID der Eigenschaft, wie sie in der Datei steht → Anzeigename. */
  readonly displayNames: ReadonlyMap<string, string>;
  /** Mindestens eine Ansicht. */
  readonly views: readonly BaseViewDefinition[];
  /** Die Datei nennt keine Ansicht; `views` enthält dann nur die Voreinstellung. */
  readonly implicitView: boolean;
}

export class BaseFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BaseFormatError';
  }
}

export type BasePropertySource = 'note' | 'file' | 'formula';

export interface BaseProperty {
  readonly type: BasePropertySource;
  readonly name: string;
}

const PROPERTY_ID = /^(note|file|formula)\.(.+)$/s;

/** Zerlegt eine ID wie `file.name`; ohne Vorsatz ist es eine Eigenschaft der Notiz. */
export function parsePropertyReference(id: string): BaseProperty {
  const match = PROPERTY_ID.exec(id);
  return match
    ? { type: match[1] as BasePropertySource, name: match[2]! }
    : { type: 'note', name: id };
}

export function propertyReference(id: string): string {
  const { type, name } = parsePropertyReference(id);
  return `${type}.${name}`;
}

const FILE_LABELS = {
  name: 'bases.fileName',
  basename: 'bases.fileBasename',
  path: 'bases.filePath',
  folder: 'bases.fileFolder',
  ext: 'bases.fileExtension',
  size: 'bases.fileSize',
  ctime: 'bases.fileCreated',
  mtime: 'bases.fileModified',
  tags: 'bases.fileTags',
  links: 'bases.fileLinks',
  embeds: 'bases.fileEmbeds',
  backlinks: 'bases.fileBacklinks',
} as const;

function isFileLabel(name: string): name is keyof typeof FILE_LABELS {
  return Object.hasOwn(FILE_LABELS, name);
}

/** Überschrift einer Spalte: aus `properties.<id>.displayName`, sonst aus dem Namen. */
export function propertyLabel(base: BaseDefinition, id: string): string {
  const { type, name } = parsePropertyReference(id);
  const own =
    base.displayNames.get(`${type}.${name}`) ??
    (type === 'note' ? base.displayNames.get(name) : undefined);
  if (own !== undefined) return own;
  return type === 'file' && isFileLabel(name) ? t(FILE_LABELS[name]) : name;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function recordOf(value: unknown, where: string): Record<string, unknown> {
  if (value === null || value === undefined) return {};
  if (!isRecord(value)) throw new BaseFormatError(t('baseErrors.notAMap', { where }));
  return value;
}

function listOf(value: unknown, where: string): unknown[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) throw new BaseFormatError(t('baseErrors.notAList', { where }));
  return value;
}

function textMap(value: unknown, where: string): Map<string, string> {
  return new Map(
    Object.entries(recordOf(value, where)).map(([key, text]) => {
      if (typeof text !== 'string' && typeof text !== 'number' && typeof text !== 'boolean') {
        throw new BaseFormatError(t('baseErrors.notAText', { where: `${where}.${key}` }));
      }
      return [key, String(text)];
    }),
  );
}

function filterOf(value: unknown, where: string): BaseFilter | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return String(value);
  if (isRecord(value)) {
    const keys = Object.keys(value);
    const key = keys[0];
    if (keys.length === 1 && (key === 'and' || key === 'or' || key === 'not')) {
      const items = listOf(value[key], `${where}.${key}`).flatMap((item) => {
        const filter = filterOf(item, `${where}.${key}`);
        return filter === null ? [] : [filter];
      });
      return { [key]: items } as unknown as BaseFilter;
    }
  }
  throw new BaseFormatError(t('baseErrors.invalidFilter', { where }));
}

function sortOf(value: unknown, where: string): BaseSort | null {
  if (typeof value === 'string') return { property: propertyReference(value), direction: 'ASC' };
  const record = recordOf(value, where);
  const property = record['property'];
  if (typeof property !== 'string' || property === '') return null;
  const direction = String(record['direction'] ?? 'ASC').toUpperCase();
  return {
    property: propertyReference(property),
    direction: direction === 'DESC' ? 'DESC' : 'ASC',
  };
}

function viewOf(value: unknown, index: number): BaseViewDefinition {
  const where = `views[${index + 1}]`;
  const record = recordOf(value, where);
  const type = typeof record['type'] === 'string' ? record['type'] : 'table';
  const name = record['name'];
  const order = listOf(record['order'], `${where}.order`)
    .filter((id) => typeof id === 'string')
    .map(propertyReference);
  const limit = record['limit'];
  const groupOrder = record['groupOrder'];
  return {
    type,
    name:
      typeof name === 'string' || typeof name === 'number'
        ? String(name)
        : t('bases.viewNumbered', { number: index + 1 }),
    filters: filterOf(record['filters'], `${where}.filters`),
    order: order.length > 0 ? order : ['file.name'],
    sort: listOf(record['sort'], `${where}.sort`).flatMap((item) => {
      const sort = sortOf(item, `${where}.sort`);
      return sort ? [sort] : [];
    }),
    limit: typeof limit === 'number' && limit > 0 ? Math.floor(limit) : null,
    groupBy:
      record['groupBy'] === undefined || record['groupBy'] === null
        ? null
        : sortOf(record['groupBy'], `${where}.groupBy`),
    groupOrder:
      groupOrder === undefined || groupOrder === null
        ? null
        : listOf(groupOrder, `${where}.groupOrder`),
    summaries: new Map(
      [...textMap(record['summaries'], `${where}.summaries`)].map(([id, summary]) => [
        propertyReference(id),
        summary,
      ]),
    ),
  };
}

/**
 * Prüft den gelesenen Inhalt einer `.base`-Datei; eine leere Datei zeigt alle Dateien des Vaults.
 * @throws BaseFormatError
 */
export function parseBaseDefinition(data: unknown): BaseDefinition {
  const record = recordOf(data, 'Base');
  const views = listOf(record['views'], 'views').map(viewOf);
  const displayNames = new Map<string, string>();
  for (const [id, settings] of Object.entries(recordOf(record['properties'], 'properties'))) {
    const name = recordOf(settings, `properties.${id}`)['displayName'];
    if (typeof name === 'string') displayNames.set(id, name);
  }
  return {
    filters: filterOf(record['filters'], 'filters'),
    formulas: textMap(record['formulas'], 'formulas'),
    summaries: textMap(record['summaries'], 'summaries'),
    displayNames,
    views: views.length > 0 ? views : [viewOf({ type: 'table', name: t('bases.table') }, 0)],
    implicitView: views.length === 0,
  };
}
