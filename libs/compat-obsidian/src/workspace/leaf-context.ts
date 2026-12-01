import type { App } from '../api/app';

/**
 * App je Tab, damit `View` im Konstruktor `this.app` setzen kann. Eigenes Modul ohne Laufzeit-
 * Importe: `view.ts` und `workspace-leaf.ts` brauchen es beide, ohne sich gegenseitig zu laden.
 */
const apps = new WeakMap<object, App>();

export function setLeafApp(leaf: object, app: App): void {
  apps.set(leaf, app);
}

export function appOfLeaf(leaf: object): App {
  const app = apps.get(leaf);
  if (!app) throw new Error('Unbekannter Tab: nicht über den Workspace von Mycel erhalten.');
  return app;
}
