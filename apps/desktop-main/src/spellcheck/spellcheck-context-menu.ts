import { contextMenuRequest, SPELLCHECK_CHANNELS, type ContextMenuParamsLike } from '@mycel/core';

/** Der Teil von Electrons `WebContents`, den die Weiterleitung braucht. */
export interface ContextMenuContents {
  /** Fenster, Popouts, DevTools, `<webview>` …; nur `window` bekommt ein Menü. */
  getType(): string;
  isDestroyed(): boolean;
  send(channel: string, ...args: unknown[]): void;
  on(
    event: 'context-menu',
    listener: (event: unknown, params: ContextMenuParamsLike) => void,
  ): unknown;
}

/**
 * Reicht den Rechtsklick eines Fensters (auch eines Popouts) an dessen Renderer weiter, sobald er
 * ein Wort mit Rechtschreibfehler trifft oder in ein bearbeitbares Feld fällt (Bauplan 9.1,
 * Rechtschreibprüfung, Schritt 3). Electron zeigt von sich aus kein Menü; das DOM-Menü der App
 * ersetzt es. Der Renderer bekommt nur Wort und Vorschläge.
 *
 * Die Meldung geht an das Hauptfenster, nicht an das Fenster des Rechtsklicks: Popouts laufen im
 * JavaScript-Kontext des Hauptfensters, und die App hört nur dort zu. Welches Fenster gemeint war,
 * erfährt der Renderer aus dem `contextmenu` im DOM, das der Meldung vorausgeht.
 *
 * `context-menu` kommt erst, nachdem die Seite ihr eigenes `contextmenu`-Ereignis behandelt hat,
 * und nur, wenn sie es nicht mit `preventDefault` verworfen hat. Der Renderer muss die Ereignisse
 * also anhand der Reihenfolge zuordnen: erst DOM, dann diese Meldung.
 */
export function forwardContextMenu(
  contents: ContextMenuContents,
  options: {
    readonly isSpellcheckEnabled: () => boolean;
    /**
     * Das Fenster, in dessen JavaScript-Kontext die App läuft und das die Meldung bekommt. Ein
     * Popout läuft im Kontext des Hauptfensters, hat aber einen eigenen `ipcRenderer`: Was an sein
     * `webContents` geht, hört die App nicht. Ohne Angabe oder ohne Hauptfenster bekommt es das
     * Fenster des Rechtsklicks.
     */
    readonly host?: () => Pick<ContextMenuContents, 'isDestroyed' | 'send'> | null;
  },
): void {
  if (contents.getType() !== 'window') return;
  contents.on('context-menu', (_event, params) => {
    const request = contextMenuRequest(params, options.isSpellcheckEnabled());
    const target = options.host?.() ?? contents;
    if (request === null || contents.isDestroyed() || target.isDestroyed()) return;
    target.send(SPELLCHECK_CHANNELS.contextMenu, request);
  });
}
