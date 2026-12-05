import type { ComponentRef, EnvironmentInjector } from '@angular/core';
import type { WorkspaceLeaf } from '@mycel/api-v2';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import { SEARCH_HOVER_SOURCE } from './search-ids';
import type { SearchPane } from './search-pane';

/** View-Typ wie beim Core-Plugin `global-search`, damit `getLeavesOfType('search')` greift. */
export const SEARCH_VIEW_TYPE = 'search';

/** Befehl, der die Suche zeigt und das Suchfeld fokussiert. */
export const SEARCH_COMMAND = 'global-search:open';

export class SearchView extends AngularView<SearchPane> {
  /** Aufrufe von außen, die vor dem Nachladen der Ansicht kamen. */
  private pending: ((pane: SearchPane) => void)[] = [];

  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./search-pane').then((module) => module.SearchPane) },
      injector,
    );
  }

  getViewType(): string {
    return SEARCH_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Suche';
  }

  override getIcon(): string {
    return 'search';
  }

  setQuery(query: string): void {
    this.withPane((pane) => pane.setQuery(query));
  }

  focusInput(): void {
    this.withPane((pane) => pane.focusInput());
  }

  protected override onComponentCreated(ref: ComponentRef<SearchPane>): void {
    const pending = this.pending.splice(0);
    if (pending.length === 0) return;
    // Erst nach der ersten Änderungserkennung gibt es das Suchfeld.
    ref.changeDetectorRef.detectChanges();
    for (const action of pending) action(ref.instance);
  }

  private withPane(action: (pane: SearchPane) => void): void {
    if (this.instance) action(this.instance);
    else this.pending.push(action);
  }
}

/**
 * Volltextsuche als internes Plugin (Bauplan 5, P2), standardmäßig in der linken Seitenleiste
 * neben dem Dateibaum. Strg+Umschalt+F bzw. ⌘+Umschalt+F zeigt sie und fokussiert das Suchfeld.
 */
export const searchPlugin = dockViewPlugin({
  id: 'global-search',
  viewType: SEARCH_VIEW_TYPE,
  side: 'left',
  commandName: 'Suche anzeigen',
  icon: 'search',
  hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'F' }],
  onReveal: (leaf) => {
    if (leaf.view instanceof SearchView) leaf.view.focusInput();
  },
  createView: (leaf, { injector }) => new SearchView(leaf, injector),
  load: ({ workbench, disposables }) => {
    disposables.add(
      workbench.hoverLinks.registerSource(SEARCH_HOVER_SOURCE, {
        display: 'Suche',
        defaultMod: true,
      }),
    );
  },
});
