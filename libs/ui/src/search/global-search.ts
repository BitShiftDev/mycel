import { inject, Service } from '@angular/core';
import { VaultSession } from '../session/vault-session';
import { SEARCH_VIEW_TYPE, SearchView } from './search-plugin';

/**
 * Öffnet die Suche mit einer Abfrage, etwa für einen Klick auf einen Tag (`tag:#projekt`).
 * Gegenstück zu `openGlobalSearch` des gleichnamigen Core-Plugins.
 */
@Service()
export class GlobalSearch {
  private readonly session = inject(VaultSession);

  async open(query: string): Promise<void> {
    const workspace = this.session.workspace();
    if (!workspace) return;
    try {
      const leaf = await workspace.ensureDockLeaf('left', SEARCH_VIEW_TYPE);
      await leaf.whenIdle();
      workspace.revealLeaf(leaf);
      if (!(leaf.view instanceof SearchView)) return;
      leaf.view.setQuery(query);
      leaf.view.focusInput();
    } catch (error) {
      this.session.error.set(error instanceof Error ? error.message : String(error));
    }
  }
}
