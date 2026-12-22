import { inject, Service } from '@angular/core';
import { openSearch } from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';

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
      await openSearch(workspace, query);
    } catch (error) {
      this.session.error.set(error instanceof Error ? error.message : String(error));
    }
  }
}
