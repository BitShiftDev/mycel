import type { Workspace } from '@mycel/api-v2';

/** Zeigt den vorhandenen Tab mit dieser Ansicht oder öffnet einen neuen im Hauptbereich. */
export async function openSingleTab(workspace: Workspace, viewType: string): Promise<void> {
  const existing = workspace.getLeavesOfType(viewType)[0];
  if (existing) {
    workspace.revealLeaf(existing);
    workspace.setActiveLeaf(existing);
    return;
  }
  const leaf = workspace.getLeaf('tab');
  await workspace.setViewState(leaf, { type: viewType });
  workspace.setActiveLeaf(leaf);
}
