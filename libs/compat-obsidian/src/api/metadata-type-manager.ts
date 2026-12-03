import type { Properties, PropertyType } from '@mycel/api-v2';

export type { PropertyType };

export interface PropertyInfo {
  name: string;
  type: PropertyType;
  /** In wie vielen Notizen die Eigenschaft vorkommt. */
  count: number;
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.metadataTypeManager`, die Typen der Eigenschaften aus
 * dem Frontmatter. Plugins wie Tasks lesen `getAllProperties()` und setzen eigene Typen mit
 * `setType`.
 *
 * Eine Hülle um die Eigenschaften aus API v2 (Bauplan 5, P4): Typen kommen aus
 * `.obsidian/types.json`, darüber `.mycel/types.json`, sonst aus den Werten im Index. `setType`
 * schreibt nur in den eigenen Ordner (Bauplan 7).
 */
export class MetadataTypeManager {
  readonly #properties: Properties;

  constructor(properties: Properties) {
    this.#properties = properties;
  }

  /** Alle Eigenschaften im Vault nach Namen in Kleinbuchstaben. */
  getAllProperties(): Record<string, PropertyInfo> {
    const result: Record<string, PropertyInfo> = {};
    for (const [key, info] of this.#properties.all()) result[key] = { ...info };
    return result;
  }

  getPropertyInfo(name: string): PropertyInfo | null {
    return this.getAllProperties()[name.toLowerCase()] ?? null;
  }

  getAssignedType(name: string): PropertyType | null {
    return this.#properties.assignedType(name);
  }

  setType(name: string, type: PropertyType): void {
    this.#save(this.#properties.setType(name, type));
  }

  unsetType(name: string): void {
    this.#save(this.#properties.setType(name, null));
  }

  #save(write: Promise<void>): void {
    write.catch((error: unknown) => console.error('types.json ließ sich nicht schreiben:', error));
  }
}
