/** Das Hauptfenster trägt die Globals, über die Plugins das benutzte Fenster finden. */
type ActiveGlobals = Window & { activeWindow?: Window; activeDocument?: Document };

function activate(main: ActiveGlobals, win: Window): void {
  main.activeWindow = win;
  main.activeDocument = win.document;
}

/**
 * Lässt `activeWindow` und `activeDocument` dem Fokus folgen, solange ein eigenes Fenster offen ist
 * (`obsidian.d.ts`, Bauplan 6.3): Plugins hängen Menüs und Popover dort ein und landeten sonst
 * immer im Hauptfenster. Der Rückgabewert beendet das und stellt das Hauptfenster wieder ein.
 */
export function followActiveWindow(main: Window, popout: Window): () => void {
  const onPopoutFocus = () => activate(main, popout);
  const onMainFocus = () => activate(main, main);
  popout.addEventListener('focus', onPopoutFocus);
  main.addEventListener('focus', onMainFocus);
  return () => {
    popout.removeEventListener('focus', onPopoutFocus);
    main.removeEventListener('focus', onMainFocus);
    if ((main as ActiveGlobals).activeWindow === popout) activate(main, main);
  };
}
