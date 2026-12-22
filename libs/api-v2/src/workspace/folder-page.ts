import type { ViewState } from '@mycel/core';

/**
 * View-Typ der Ordnerseite. Der Workspace muss ihn kennen, weil sie im Pfad anders steht als eine
 * Datei: Sie braucht die ganze Breite und wird zum Streifen, sobald man daraus etwas öffnet.
 */
export const FOLDER_PAGE_VIEW_TYPE = 'mycel-folder';

/** View-Typ des Eingangs, in dem neue Dateien auf ihren Platz warten. */
export const INBOX_VIEW_TYPE = 'mycel-inbox';

/** View-Typ der Startansicht „Heute“. */
export const TODAY_VIEW_TYPE = 'mycel-today';

/** View-Typ der Karte rund um eine Datei. */
export const MAP_VIEW_TYPE = 'mycel-map';

/** View-Typ des Kalenders; `calendar` heißt schon die Ansicht eines verbreiteten Plugins. */
export const CALENDAR_VIEW_TYPE = 'mycel-calendar';

const PAGE_TYPES: ReadonlySet<string> = new Set([
  FOLDER_PAGE_VIEW_TYPE,
  INBOX_VIEW_TYPE,
  TODAY_VIEW_TYPE,
  MAP_VIEW_TYPE,
  CALENDAR_VIEW_TYPE,
]);

/** Ob ein Tab eine Seite zeigt, die im Pfad allein steht: Ordnerseite, „Heute“, Karte und die übrigen. */
export function isPageState(view: ViewState): boolean {
  return PAGE_TYPES.has(view.type);
}

/** Zustand einer Ordnerseite; der Stamm des Vaults ist `/`. */
export function folderPageState(folder: string): ViewState {
  return { type: FOLDER_PAGE_VIEW_TYPE, state: { folder } };
}

/** Ordner, den ein Tab mit diesem Zustand zeigt; `null` bei allen anderen Ansichten. */
export function folderOfState(view: ViewState): string | null {
  const folder = view.type === FOLDER_PAGE_VIEW_TYPE ? view.state?.['folder'] : null;
  return typeof folder === 'string' && folder !== '' ? folder : null;
}
