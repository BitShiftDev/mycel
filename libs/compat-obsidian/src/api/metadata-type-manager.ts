import type { App } from './app';

/** Ein Eigenschaftstyp, wie ihn die Eigenschaften-Ansicht kennt (`text`, `number`, `date` …). */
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

export interface PropertyInfo {
  name: string;
  type: PropertyType;
  /** In wie vielen Notizen die Eigenschaft vorkommt. */
  count: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?/;

/** Typ, den der Wert einer Eigenschaft nahelegt. */
function inferType(name: string, value: unknown): PropertyType {
  if (name === 'tags') return 'tags';
  if (name === 'aliases') return 'aliases';
  if (Array.isArray(value)) return 'multitext';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'checkbox';
  if (typeof value === 'string' && DATETIME.test(value)) return 'datetime';
  if (typeof value === 'string' && DATE.test(value)) return 'date';
  return 'text';
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.metadataTypeManager`, die Typen der Eigenschaften aus
 * dem Frontmatter. Plugins wie Tasks lesen `getAllProperties()` und setzen eigene Typen mit
 * `setType`.
 *
 * Die Typen ergeben sich aus den Werten im Index; gesetzte Typen gelten bis zum Schließen des
 * Vaults. `.obsidian/types.json` liest und schreibt Mycel noch nicht (Bauplan 7: nur gezielt in
 * `.obsidian/` schreiben); das gehört zu den Eigenschaften in P4.
 */
export class MetadataTypeManager {
  readonly #app: App;
  readonly #assigned = new Map<string, PropertyType>();

  constructor(app: App) {
    this.#app = app;
  }

  /** Alle Eigenschaften im Vault nach Namen in Kleinbuchstaben. */
  getAllProperties(): Record<string, PropertyInfo> {
    const result: Record<string, PropertyInfo> = {};
    const { metadataCache } = this.#app;
    for (const path of metadataCache.getCachedFiles()) {
      const frontmatter = metadataCache.getCache(path)?.frontmatter;
      if (!frontmatter) continue;
      for (const [name, value] of Object.entries(frontmatter)) {
        const key = name.toLowerCase();
        const info = result[key];
        if (info) info.count++;
        else
          result[key] = {
            name,
            type: this.getAssignedType(name) ?? inferType(key, value),
            count: 1,
          };
      }
    }
    for (const [key, type] of this.#assigned) {
      result[key] ??= { name: key, type, count: 0 };
    }
    return result;
  }

  getPropertyInfo(name: string): PropertyInfo | null {
    return this.getAllProperties()[name.toLowerCase()] ?? null;
  }

  getAssignedType(name: string): PropertyType | null {
    return this.#assigned.get(name.toLowerCase()) ?? null;
  }

  setType(name: string, type: PropertyType): void {
    this.#assigned.set(name.toLowerCase(), type);
  }

  unsetType(name: string): void {
    this.#assigned.delete(name.toLowerCase());
  }
}
