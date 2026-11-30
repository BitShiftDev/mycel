import { type Disposable, toDisposable } from '../lifecycle/disposable';

/** Geordnete Liste von Beiträgen mit eindeutiger ID, etwa Einstellungs-Tabs. */
export class ContributionList<T extends { readonly id: string }> {
  private readonly items: T[] = [];

  /** Fügt einen Beitrag hinzu; `dispose()` entfernt genau diesen wieder. */
  add(item: T): Disposable {
    if (this.items.some((existing) => existing.id === item.id)) {
      throw new Error(`Beitrag "${item.id}" ist bereits registriert.`);
    }
    this.items.push(item);
    return toDisposable(() => {
      const index = this.items.indexOf(item);
      if (index >= 0) this.items.splice(index, 1);
    });
  }

  get(id: string): T | undefined {
    return this.items.find((item) => item.id === id);
  }

  list(): readonly T[] {
    return [...this.items];
  }
}
