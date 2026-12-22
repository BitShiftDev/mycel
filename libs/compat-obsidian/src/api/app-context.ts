import type { Workbench } from '@mycel/api-v2';
import type { App } from './app';

/**
 * Die Workbench hinter jedem `App`-Objekt. Eigenes Modul ohne Laufzeit-Importe, damit Teile der
 * API wie `setIcon`, `Notice` und `MarkdownRenderer` sie erreichen, ohne `app.ts` und damit den
 * ganzen Workspace zu laden; sonst entstünden Import-Kreise, in denen Basisklassen noch fehlen.
 */
/** Unter diesem Schlüssel steht an jeder App sie selbst; ein Proxy davor reicht ihn durch. */
const REAL_APP = Symbol('mycel.app');

/** Kennzeichnet eine neue App, damit {@link AppMap} sie auch hinter einem Proxy erkennt. */
export function markRealApp(app: App): void {
  Object.defineProperty(app, REAL_APP, { value: app });
}

/**
 * Zustand je App außerhalb der Instanz. Anders als eine schlichte `WeakMap` findet sie ihn auch,
 * wenn ein Plugin die App in einen `Proxy` wickelt und Mycels Getter mit dem Proxy als `this`
 * laufen (Kanban blendet so Einstellungen des Editors aus).
 */
export class AppMap<T> {
  readonly #values = new WeakMap<App, T>();

  get(app: App): T | undefined {
    return this.#values.get(realAppOf(app));
  }

  has(app: App): boolean {
    return this.#values.has(realAppOf(app));
  }

  set(app: App, value: T): void {
    this.#values.set(realAppOf(app), value);
  }
}

function realAppOf(app: App): App {
  return (app as { [REAL_APP]?: App })[REAL_APP] ?? app;
}

const workbenches = new AppMap<Workbench>();
let current: Workbench | null = null;

/** Verbindet eine neue App mit ihrer Workbench; nur für den Konstruktor von `App`. */
export function bindWorkbench(app: App, workbench: Workbench): void {
  markRealApp(app);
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
