import type { Workbench } from '@mycel/api-v2';
import type { App } from './app';

/**
 * Die Workbench hinter jedem `App`-Objekt. Eigenes Modul ohne Laufzeit-Importe, damit Teile der
 * API wie `setIcon`, `Notice` und `MarkdownRenderer` sie erreichen, ohne `app.ts` und damit den
 * ganzen Workspace zu laden; sonst entstünden Import-Kreise, in denen Basisklassen noch fehlen.
 */
const workbenches = new WeakMap<App, Workbench>();
let current: Workbench | null = null;

/** Verbindet eine neue App mit ihrer Workbench; nur für den Konstruktor von `App`. */
export function bindWorkbench(app: App, workbench: Workbench): void {
  workbenches.set(app, workbench);
  current = workbench;
}

/** Die Workbench hinter einem `App`-Objekt; nicht Teil der Plugin-API. */
export function workbenchOf(app: App): Workbench {
  const workbench = workbenches.get(app);
  if (!workbench) throw new Error('Unbekanntes App-Objekt: nicht von Mycel erzeugt.');
  return workbench;
}

/**
 * Die Workbench der zuletzt erzeugten App. Für API-Teile ohne `app`-Parameter wie `Notice` und
 * `setIcon()`; es gibt je Renderer genau eine App.
 */
export function currentWorkbench(): Workbench {
  if (!current) throw new Error('Mycel ist noch nicht gestartet: es gibt kein App-Objekt.');
  return current;
}
