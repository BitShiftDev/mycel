import type { Keymap, Scope, Workbench } from '@mycel/api-v2';
import { Commands } from './commands';

const workbenches = new WeakMap<App, Workbench>();
const commandsByApp = new WeakMap<App, Commands>();
let current: Workbench | null = null;

/**
 * Das `app`-Objekt, das Plugins im Konstruktor bekommen.
 *
 * Stand P0: nur die Anbindung an die {@link Workbench}. `vault`, `workspace`, `metadataCache` und
 * `fileManager` folgen mit den Kern-Bibliotheken (Bauplan 5, P0–P2); bis dahin fehlen sie
 * bewusst, statt halb zu funktionieren.
 */
export class App {
  constructor(workbench: Workbench) {
    workbenches.set(this, workbench);
    current = workbench;
  }

  /** Tastenbereiche; Plugins schieben eigene `Scope`s darauf (Bauplan 6.2, Stufe 2). */
  get keymap(): Keymap {
    return workbenchOf(this).keymap;
  }

  /** Bereich der App: Elternbereich für eigene `Scope`s von Plugins. */
  get scope(): Scope {
    return workbenchOf(this).keymap.rootScope;
  }

  /** Inoffiziell, aber verbreitet: `app.commands.executeCommandById` (Bauplan 6.2, Stufe 3). */
  get commands(): Commands {
    let commands = commandsByApp.get(this);
    if (!commands) {
      commands = new Commands(workbenchOf(this));
      commandsByApp.set(this, commands);
    }
    return commands;
  }

  /** Dunkles Theme aktiv? Themes schalten über die Klasse `theme-dark` am `body` (Bauplan 7). */
  isDarkMode(): boolean {
    return workbenchOf(this).document.body.classList.contains('theme-dark');
  }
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
