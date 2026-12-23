import { t } from '@mycel/i18n';
import { type Disposable, toDisposable } from '../lifecycle/disposable';

/** Geordnete Liste von Beiträgen mit eindeutiger ID, etwa Einstellungs-Tabs. */
export class ContributionList<T extends { readonly id: string }> {
  private readonly items: T[] = [];
  private readonly listeners = new Set<() => void>();

  /** Fügt einen Beitrag hinzu; `dispose()` entfernt genau diesen wieder. */
  add(item: T): Disposable {
    if (this.items.some((existing) => existing.id === item.id)) {
      throw new Error(t('errors.contributionExists', { id: item.id }));
    }
    this.items.push(item);
    this.notify();
    return toDisposable(() => {
      const index = this.items.indexOf(item);
      if (index < 0) return;
      this.items.splice(index, 1);
      this.notify();
    });
  }

  get(id: string): T | undefined {
    return this.items.find((item) => item.id === id);
  }

  list(): readonly T[] {
    return [...this.items];
  }

  /**
   * Meldet Hinzufügen und Entfernen, etwa damit ein offener Einstellungsdialog den Tab eines
   * gerade deaktivierten Plugins entfernt.
   */
  onChange(listener: () => void): Disposable {
    this.listeners.add(listener);
    return toDisposable(() => this.listeners.delete(listener));
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}
