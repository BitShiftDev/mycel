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
import { t } from '@mycel/i18n';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import type { Menu } from '../menu/menu';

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
  { type: 'text', name: t('properties.text'), icon: 'type' },
  { type: 'multitext', name: t('properties.list'), icon: 'list' },
  { type: 'number', name: t('properties.number'), icon: 'hash' },
  { type: 'checkbox', name: t('properties.checkbox'), icon: 'square-check' },
  { type: 'date', name: t('properties.date'), icon: 'calendar' },
  { type: 'datetime', name: t('properties.dateTime'), icon: 'clock' },
  { type: 'tags', name: t('properties.tags'), icon: 'tag' },
  { type: 'aliases', name: t('properties.aliases'), icon: 'corner-down-right' },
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

/**
 * Ergänzt das Menü einer oder mehrerer Eigenschaften; `source` nennt das Menü, bisher nur
 * `property-editor` (die Eigenschaften einer Notiz).
 */
export type PropertyMenuContributor = (
  menu: Menu,
  names: readonly string[],
  source: string,
) => void;

export interface PropertiesOptions {
  readonly config: VaultConfig;
  readonly metadataCache: MetadataCache;
}

function isDateType(type: PropertyType): boolean {
  return type === 'date' || type === 'datetime';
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
  /** Von Plugins festgelegte Typen je Name; es gilt die älteste Anmeldung. */
  private readonly registered = new Map<string, { type: PropertyType }[]>();
  private readonly menuContributors = new Set<PropertyMenuContributor>();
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
    this.cached ??= collectProperties(this.frontmatters(), this.assignedTypes());
    return this.cached;
  }

  /** Festgelegter Typ (reserviert, von einem Plugin oder aus `types.json`), sonst `null`. */
  assignedType(name: string): PropertyType | null {
    const key = name.toLowerCase();
    return (
      reservedPropertyType(name) ??
      this.registered.get(key)?.[0]?.type ??
      this.config.propertyTypes.get(key) ??
      null
    );
  }

  /**
   * Typ, als der eine Eigenschaft bearbeitet wird: festgelegt, sonst wie im Rest des Vaults, sonst
   * wie es der Wert nahelegt, sonst Text. Ob ein Datum eine Uhrzeit hat, entscheidet dabei der Wert
   * selbst: TaskNotes schreibt `scheduled` mal mit und mal ohne.
   */
  typeOf(name: string, value?: unknown): PropertyType {
    const assigned = this.assignedType(name);
    if (assigned) return assigned;
    const common = this.all().get(name.toLowerCase())?.type;
    const own = inferPropertyType(name, value);
    if (own && common && isDateType(own) && isDateType(common)) return own;
    return common ?? own ?? 'text';
  }

  /**
   * Ob sich der Typ ändern lässt; nicht bei `tags`, `aliases`, `cssclasses` und nicht, solange
   * ein Plugin ihn festlegt.
   */
  canChangeType(name: string): boolean {
    return reservedPropertyType(name) === null && !this.registered.has(name.toLowerCase());
  }

  /**
   * Legt den Typ fest, bis die Anmeldung aufgehoben wird, ohne `types.json` zu ändern. Haben
   * mehrere denselben Namen angemeldet, gilt die älteste.
   */
  registerType(name: string, type: PropertyType): Disposable {
    const key = name.toLowerCase();
    const entry = { type };
    this.registered.set(key, [...(this.registered.get(key) ?? []), entry]);
    this.typesChanged();
    return toDisposable(() => {
      const rest = (this.registered.get(key) ?? []).filter((other) => other !== entry);
      if (rest.length > 0) this.registered.set(key, rest);
      else this.registered.delete(key);
      this.typesChanged();
    });
  }

  /** Hängt eigene Einträge an die Menüs von Eigenschaften, etwa für Plugins. */
  addMenuContributor(contributor: PropertyMenuContributor): Disposable {
    this.menuContributors.add(contributor);
    return toDisposable(() => void this.menuContributors.delete(contributor));
  }

  /** Lässt alle Beiträge ihre Einträge an `menu` hängen. */
  contributeMenu(menu: Menu, names: readonly string[], source: string): void {
    for (const contributor of [...this.menuContributors]) {
      try {
        contributor(menu, names, source);
      } catch (error) {
        console.error('Fehler beim Ergänzen eines Eigenschaftsmenüs:', error);
      }
    }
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

  private typesChanged(): void {
    this.cached = null;
    this.changes.emit();
  }

  private assignedTypes(): ReadonlyMap<string, PropertyType> {
    if (this.registered.size === 0) return this.config.propertyTypes;
    const types = new Map(this.config.propertyTypes);
    for (const [name, [first]] of this.registered) if (first) types.set(name, first.type);
    return types;
  }

  private *frontmatters() {
    for (const path of this.metadataCache.cachedPaths()) {
      yield this.metadataCache.getCache(path)?.frontmatter;
    }
  }
}
