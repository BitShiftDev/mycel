import type { WorkspaceLeaf as LeafRuntime } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import type { App } from '../api/app';

/**
 * App und Tab aus API v2 je Hülle, damit `View` im Konstruktor `this.app` setzen und eine
 * `MarkdownView` sich ihren Editor holen kann. Eigenes Modul ohne Laufzeit-Importe: `view.ts` und
 * `workspace-leaf.ts` brauchen es beide, ohne sich gegenseitig zu laden.
 */
const apps = new WeakMap<object, App>();
const runtimes = new WeakMap<object, LeafRuntime>();

export function setLeafContext(leaf: object, app: App, runtime: LeafRuntime): void {
  apps.set(leaf, app);
  runtimes.set(leaf, runtime);
}

export function appOfLeaf(leaf: object): App {
  const app = apps.get(leaf);
  if (!app) throw new Error(t('pluginErrors.unknownLeaf'));
  return app;
}

export function runtimeOfLeaf(leaf: object): LeafRuntime {
  const runtime = runtimes.get(leaf);
  if (!runtime) throw new Error(t('pluginErrors.unknownLeaf'));
  return runtime;
}
