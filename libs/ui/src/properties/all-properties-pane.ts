import { Component, computed, effect, inject, signal, ViewEncapsulation } from '@angular/core';
import { propertyTypeInfo, type PropertyInfo } from '@mycel/api-v2';
import { t, textComparer } from '@mycel/i18n';
import { Icon } from '../icons/icon';
import { GlobalSearch } from '../search/global-search';
import { VaultSession } from '../session/vault-session';

/** Sortierung der Liste: nach Namen oder nach Häufigkeit. */
export type PropertySort = 'name' | 'count';

/** Eine Eigenschaft in der Liste, fertig zum Anzeigen. */
interface PropertyItem {
  readonly key: string;
  readonly name: string;
  readonly count: number;
  readonly icon: string;
  readonly typeName: string;
}

const compareNames = textComparer();

/** Sortiert die Eigenschaften des Vaults für die Übersicht. */
export function sortProperties(
  properties: Iterable<PropertyInfo>,
  sort: PropertySort,
): PropertyItem[] {
  const items = [...properties].map((info) => {
    const type = propertyTypeInfo(info.type);
    return {
      key: info.name.toLowerCase(),
      name: info.name,
      count: info.count,
      icon: type.icon,
      typeName: type.name,
    };
  });
  return items.sort(
    (a, b) =>
      (sort === 'count' ? b.count - a.count : 0) ||
      compareNames(a.name, b.name) ||
      a.name.localeCompare(b.name),
  );
}

/**
 * Inhalt der View „Alle Eigenschaften“ (Bauplan 5, P4: Properties): jede Eigenschaft im Vault mit
 * Typ und Zahl der Notizen. Ein Klick sucht die Notizen mit dieser Eigenschaft (`[name]`).
 */
@Component({
  selector: 'my-all-properties-pane',
  imports: [Icon],
  templateUrl: './all-properties-pane.html',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'all-properties-container link-pane' },
})
export class AllPropertiesPane {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly globalSearch = inject(GlobalSearch);

  protected readonly sort = signal<PropertySort>('name');
  /** Zählt geänderte Typen; die Eigenschaften selbst melden sich nicht als Signal. */
  private readonly typesVersion = signal(0);

  protected readonly items = computed(() => {
    this.session.metadataVersion();
    this.typesVersion();
    const properties = this.session.workbench()?.properties;
    return properties ? sortProperties(properties.all().values(), this.sort()) : [];
  });

  constructor() {
    effect((onCleanup) => {
      const properties = this.session.workbench()?.properties;
      if (!properties) return;
      const subscription = properties.onChange(() => this.typesVersion.update((v) => v + 1));
      onCleanup(() => subscription.dispose());
    });
  }

  protected toggleSort(): void {
    this.sort.update((sort) => (sort === 'name' ? 'count' : 'name'));
  }

  protected showNotes(item: PropertyItem): void {
    void this.globalSearch.open(`[${item.name}]`);
  }
}
