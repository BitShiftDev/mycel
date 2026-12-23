import {
  PROPERTY_TYPE_INFO,
  propertyTypeInfo,
  type Disposable,
  type Properties,
  type PropertyType,
} from '@mycel/api-v2';

import { t } from '@mycel/i18n';
import { Events } from './events';

export type { PropertyType };

export interface PropertyInfo {
  name: string;
  type: PropertyType;
  /** In wie vielen Notizen die Eigenschaft vorkommt. */
  count: number;
}

/** Ein Eintrag in `registeredTypeWidgets`: Beschreibung eines Eigenschaftstyps. */
export interface TypeWidget {
  type: string;
  icon: string;
  name: () => string;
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
export class MetadataTypeManager extends Events {
  /**
   * Die Typen nach ID, dazu `unknown`. Plugins ergänzen oder umwickeln Einträge; Mycels
   * Eigenschaften-Editor zeichnet vorerst nur seine eigenen Typen.
   */
  readonly registeredTypeWidgets: Record<string, TypeWidget> = Object.fromEntries(
    [
      ...PROPERTY_TYPE_INFO,
      { type: 'unknown', name: t('properties.unknown'), icon: 'file-question' },
    ].map(({ type, name, icon }) => [type, { type, icon, name: () => name }]),
  );
  readonly #properties: Properties;

  constructor(properties: Properties) {
    super();
    this.#properties = properties;
    properties.onChange(() => this.trigger('changed'));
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

  getWidget(type: string): TypeWidget {
    return this.registeredTypeWidgets[type] ?? this.registeredTypeWidgets['unknown']!;
  }

  /** Der festgelegte Typ einer Eigenschaft (`expected`) und der zum Wert passende. */
  getTypeInfo(
    property: string | { key: string; value?: unknown },
    value?: unknown,
  ): {
    expected: TypeWidget;
    inferred: TypeWidget;
  } {
    // Ältere Plugins rufen `getTypeInfo(name, wert)` (Chord Sheets).
    const info = typeof property === 'string' ? { key: property, value } : property;
    const assigned = this.#properties.assignedType(info.key);
    const inferred = propertyTypeInfo(this.#properties.typeOf(info.key, info.value)).type;
    return { expected: this.getWidget(assigned ?? inferred), inferred: this.getWidget(inferred) };
  }

  getAssignedType(name: string): PropertyType | null {
    return this.#properties.assignedType(name);
  }

  /** Neuerer Name von {@link getAssignedType}. */
  getAssignedWidget(name: string): string | null {
    return this.getAssignedType(name);
  }

  setType(name: string, type: PropertyType): void {
    this.#save(this.#properties.setType(name, type));
  }

  unsetType(name: string): void {
    this.#save(this.#properties.setType(name, null));
  }

  /** Für `Plugin.registerPropertyType`: Typ festlegen, ohne `types.json` zu ändern. */
  registerType(name: string, type: PropertyType): Disposable {
    return this.#properties.registerType(name, type);
  }

  #save(write: Promise<void>): void {
    write.catch((error: unknown) => console.error('types.json ließ sich nicht schreiben:', error));
  }
}
