import {
  collectProperties,
  Emitter,
  inferPropertyType,
  reservedPropertyType,
  type MetadataCache,
  type PropertyInfo,
  type PropertyType,
  type VaultConfig,
} from '@mycel/core';
import { type Disposable, toDisposable } from '../lifecycle/disposable';

/**
 * Wie Eigenschaften in Notizen erscheinen; Schlüssel `propertiesInDocument` in
 * `.obsidian/app.json`. `visible`: als Editor über dem Text, `hidden`: gar nicht, `source`: als
 * YAML wie geschrieben.
 */
export type PropertiesDisplay = 'visible' | 'hidden' | 'source';

/** Ein Typ mit Namen und Icon für die Typauswahl. */
export interface PropertyTypeInfo {
  readonly type: PropertyType;
  readonly name: string;
  readonly icon: string;
}

/** Die eingebauten Typen; `tags` und `aliases` gehören nur zu ihren reservierten Eigenschaften. */
export const PROPERTY_TYPE_INFO: readonly PropertyTypeInfo[] = [
  { type: 'text', name: 'Text', icon: 'type' },
  { type: 'multitext', name: 'Liste', icon: 'list' },
  { type: 'number', name: 'Zahl', icon: 'hash' },
  { type: 'checkbox', name: 'Kontrollkästchen', icon: 'square-check' },
  { type: 'date', name: 'Datum', icon: 'calendar' },
  { type: 'datetime', name: 'Datum und Uhrzeit', icon: 'clock' },
  { type: 'tags', name: 'Tags', icon: 'tag' },
  { type: 'aliases', name: 'Aliasse', icon: 'corner-down-right' },
];

/** Typen, die der Nutzer frei wählen kann. */
export const SELECTABLE_PROPERTY_TYPES = PROPERTY_TYPE_INFO.filter(
  (info) => info.type !== 'tags' && info.type !== 'aliases',
);

/** Name und Icon eines Typs; unbekannte Typen von Plugins erscheinen als Text. */
export function propertyTypeInfo(type: PropertyType): PropertyTypeInfo {
  return (
    PROPERTY_TYPE_INFO.find((info) => info.type === type) ?? { type, name: type, icon: 'type' }
  );
}

function displayOf(value: unknown): PropertiesDisplay {
  return value === 'hidden' || value === 'source' ? value : 'visible';
}

export interface PropertiesOptions {
  readonly config: VaultConfig;
  readonly metadataCache: MetadataCache;
}

/**
 * Eigenschaften im Vault (Bauplan 5, P4: Properties): festgelegte Typen aus `types.json`, die aus
 * den Werten geschlossenen Typen und die Darstellung in Notizen. Grundlage für den Editor über
 * dem Text, die Übersicht aller Eigenschaften und `app.metadataTypeManager` der
 * Kompatibilitätsschicht.
 *
 * Die Übersicht über den Vault rechnet erst, wenn jemand fragt, und merkt sich das Ergebnis bis
 * zur nächsten Änderung im Index.
 */
export class Properties {
  private readonly config: VaultConfig;
  private readonly metadataCache: MetadataCache;
  private readonly changes = new Emitter<void>();
  private cached: Map<string, PropertyInfo> | null = null;
  private display: PropertiesDisplay;
  private readonly unsubscribe: (() => void)[];

  constructor(options: PropertiesOptions) {
    this.config = options.config;
    this.metadataCache = options.metadataCache;
    this.display = displayOf(this.config.get('propertiesInDocument'));
    this.unsubscribe = [
      this.metadataCache.on((event) => {
        if (event.type === 'changed' || event.type === 'deleted') this.cached = null;
      }),
      this.config.onPropertyTypes(() => {
        this.cached = null;
        this.changes.emit();
      }),
      this.config.on(() => {
        const display = displayOf(this.config.get('propertiesInDocument'));
        if (display === this.display) return;
        this.display = display;
        this.changes.emit();
      }),
    ];
  }

  /** Darstellung der Eigenschaften in Notizen. */
  get documentDisplay(): PropertiesDisplay {
    return this.display;
  }

  /** Alle Eigenschaften im Vault nach Namen in Kleinbuchstaben. */
  all(): ReadonlyMap<string, PropertyInfo> {
    this.cached ??= collectProperties(this.frontmatters(), this.config.propertyTypes);
    return this.cached;
  }

  /** Festgelegter Typ (reserviert oder aus `types.json`), sonst `null`. */
  assignedType(name: string): PropertyType | null {
    return reservedPropertyType(name) ?? this.config.propertyTypes.get(name.toLowerCase()) ?? null;
  }

  /**
   * Typ, als der eine Eigenschaft bearbeitet wird: festgelegt, sonst wie im Rest des Vaults, sonst
   * wie es der Wert nahelegt, sonst Text.
   */
  typeOf(name: string, value?: unknown): PropertyType {
    return (
      this.assignedType(name) ??
      this.all().get(name.toLowerCase())?.type ??
      inferPropertyType(name, value) ??
      'text'
    );
  }

  /** Ob sich der Typ ändern lässt; nicht bei `tags`, `aliases` und `cssclasses`. */
  canChangeType(name: string): boolean {
    return reservedPropertyType(name) === null;
  }

  /** Legt den Typ fest (`.mycel/types.json`); `null` nimmt die Festlegung zurück. */
  setType(name: string, type: PropertyType | null): Promise<void> {
    return this.config.setPropertyType(name, type);
  }

  /** Meldet geänderte Typen oder eine geänderte Darstellung. */
  onChange(listener: () => void): Disposable {
    return toDisposable(this.changes.on(listener));
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribe) unsubscribe();
    this.unsubscribe.length = 0;
  }

  private *frontmatters() {
    for (const path of this.metadataCache.cachedPaths()) {
      yield this.metadataCache.getCache(path)?.frontmatter;
    }
  }
}
