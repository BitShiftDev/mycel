import type { Workspace } from '../workspace/workspace';

/** View-Typ der Suche, wie beim gleichnamigen Core-Plugin. */
export const SEARCH_VIEW_TYPE = 'search';

/** Was die Suche von außen annimmt; ihre View liegt in der Oberfläche. */
export interface SearchAccess {
  setQuery(query: string): void;
  focusInput(): void;
}

function isSearchAccess(view: unknown): view is SearchAccess {
  const candidate = view as Partial<SearchAccess> | null;
  return typeof candidate?.setQuery === 'function' && typeof candidate.focusInput === 'function';
}

/**
 * Zeigt die Suche in der linken Seitenleiste mit einer Abfrage, etwa `tag:#projekt`. Ohne die Suche
 * (eigene Views in Tests) bleibt nur der leere Tab.
 */
export async function openSearch(workspace: Workspace, query: string): Promise<void> {
  const leaf = await workspace.ensureDockLeaf('left', SEARCH_VIEW_TYPE);
  await leaf.whenIdle();
  workspace.revealLeaf(leaf);
  const { view } = leaf;
  if (!isSearchAccess(view)) return;
  view.setQuery(query);
  view.focusInput();
}
