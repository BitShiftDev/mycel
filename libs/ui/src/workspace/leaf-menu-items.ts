import {
  toDisposable,
  type Disposable,
  type MenuItemOptions,
  type Workbench,
  type WorkspaceLeaf,
} from '@mycel/api-v2';

/** Einträge eines internen Plugins im Kontextmenü eines Tabs; leer, wenn keiner passt. */
export type LeafMenuProvider = (leaf: WorkspaceLeaf) => readonly MenuItemOptions[];

const providers = new WeakMap<Workbench, Set<LeafMenuProvider>>();

/** Meldet Einträge für das Kontextmenü der Tabs an, damit Funktionen dort sichtbar sind. */
export function registerLeafMenuItems(
  workbench: Workbench,
  provider: LeafMenuProvider,
): Disposable {
  const set = providers.get(workbench) ?? new Set();
  providers.set(workbench, set);
  set.add(provider);
  return toDisposable(() => set.delete(provider));
}

export function leafMenuItems(workbench: Workbench, leaf: WorkspaceLeaf): MenuItemOptions[] {
  return [...(providers.get(workbench) ?? [])].flatMap((provider) => provider(leaf));
}
