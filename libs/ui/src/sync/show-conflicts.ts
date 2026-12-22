import type { Workspace } from '@mycel/api-v2';

export const CONFLICTS_VIEW_TYPE = 'conflicts';

/** Zeigt die Konfliktansicht in ihrem Tab oder einem neuen, mit `copy` bei dieser Kopie. */
export async function showConflicts(workspace: Workspace, copy: string | null): Promise<void> {
  const leaf = workspace.getLeavesOfType(CONFLICTS_VIEW_TYPE)[0] ?? workspace.getLeaf('tab');
  await leaf.setViewState({
    type: CONFLICTS_VIEW_TYPE,
    ...(copy === null ? {} : { state: { path: copy } }),
  });
  workspace.revealLeaf(leaf);
  workspace.setActiveLeaf(leaf);
}
