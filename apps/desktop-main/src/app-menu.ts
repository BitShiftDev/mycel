/**
 * Anwendungsmenü und Tastenkürzel ohne Menü (Bauplan 9.1, Punkt 4).
 *
 * Unter Windows und Linux gibt es kein Menü mehr: Alles Wichtige steht in der Oberfläche und in der
 * Befehlspalette. Weil Electron Zoom und Entwicklerwerkzeuge nur über Menüeinträge kennt, übernimmt
 * `shortcutFor` diese Kürzel dort selbst. macOS behält ein Menü, ohne das dort weder Kopieren und
 * Einsetzen noch Beenden mit Cmd+Q funktionieren; es ist auf Deutsch.
 */

/** Ein Eintrag der Menüvorlage; ein Ausschnitt von Electrons `MenuItemConstructorOptions`. */
export interface MenuTemplateItem {
  label?: string;
  role?: string;
  type?: 'separator';
  submenu?: MenuTemplateItem[];
}

/** Die Menüvorlage für macOS; `null` heißt: kein Menü (Windows, Linux). */
export function applicationMenuTemplate(
  platform: NodeJS.Platform,
  appName: string,
): MenuTemplateItem[] | null {
  if (platform !== 'darwin') return null;
  const separator: MenuTemplateItem = { type: 'separator' };
  return [
    {
      label: appName,
      submenu: [
        { role: 'about', label: `Über ${appName}` },
        separator,
        { role: 'services', label: 'Dienste' },
        separator,
        { role: 'hide', label: `${appName} ausblenden` },
        { role: 'hideOthers', label: 'Andere ausblenden' },
        { role: 'unhide', label: 'Alle einblenden' },
        separator,
        { role: 'quit', label: `${appName} beenden` },
      ],
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Widerrufen' },
        { role: 'redo', label: 'Wiederholen' },
        separator,
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einsetzen' },
        { role: 'selectAll', label: 'Alles auswählen' },
      ],
    },
    {
      label: 'Darstellung',
      submenu: [
        { role: 'zoomIn', label: 'Vergrößern' },
        { role: 'zoomOut', label: 'Verkleinern' },
        { role: 'resetZoom', label: 'Originalgröße' },
        separator,
        { role: 'togglefullscreen', label: 'Vollbild' },
        { role: 'toggleDevTools', label: 'Entwicklerwerkzeuge' },
      ],
    },
    {
      label: 'Fenster',
      submenu: [
        { role: 'minimize', label: 'Im Dock ablegen' },
        { role: 'zoom', label: 'Zoomen' },
        separator,
        { role: 'front', label: 'Alle nach vorn bringen' },
      ],
    },
  ];
}

export type WindowShortcut = 'zoom-in' | 'zoom-out' | 'zoom-reset' | 'dev-tools';

/** Der Teil von Electrons `Input`, den die Kürzel brauchen. */
export interface ShortcutInput {
  readonly type: string;
  readonly key: string;
  readonly control: boolean;
  readonly alt: boolean;
  readonly meta: boolean;
  readonly shift: boolean;
}

/**
 * Welches Fensterkürzel ein Tastendruck auslöst. Unter macOS immer `null`: Dort gelten die Kürzel
 * des Menüs. Strg+Plus, Strg+Minus und Strg+0 zoomen, F12 und Strg+Umschalt+I öffnen die
 * Entwicklerwerkzeuge (Plugin-Entwickler brauchen sie).
 */
export function shortcutFor(
  input: ShortcutInput,
  platform: NodeJS.Platform,
): WindowShortcut | null {
  if (platform === 'darwin' || input.type !== 'keyDown') return null;
  if (input.key === 'F12') return 'dev-tools';
  if (!input.control || input.alt || input.meta) return null;
  if (input.shift && input.key.toLowerCase() === 'i') return 'dev-tools';
  switch (input.key) {
    case '=':
    case '+':
      return 'zoom-in';
    case '-':
    case '_':
      return 'zoom-out';
    case '0':
      return 'zoom-reset';
    default:
      return null;
  }
}

/** Der Teil von `webContents`, den die Kürzel steuern. */
export interface ShortcutTarget {
  getZoomLevel(): number;
  setZoomLevel(level: number): void;
  toggleDevTools(): void;
}

/** Zoomstufen wie in Chromium: Der Faktor ist 1,2 hoch Stufe, Stufe 0 die Originalgröße. */
const ZOOM_STEP = 0.5;
const ZOOM_MIN = -3;
const ZOOM_MAX = 5;

export function runShortcut(shortcut: WindowShortcut, target: ShortcutTarget): void {
  const clamp = (level: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, level));
  switch (shortcut) {
    case 'zoom-in':
      target.setZoomLevel(clamp(target.getZoomLevel() + ZOOM_STEP));
      break;
    case 'zoom-out':
      target.setZoomLevel(clamp(target.getZoomLevel() - ZOOM_STEP));
      break;
    case 'zoom-reset':
      target.setZoomLevel(0);
      break;
    case 'dev-tools':
      target.toggleDevTools();
      break;
  }
}
