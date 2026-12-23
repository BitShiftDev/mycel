import { t } from '@mycel/i18n';

/**
 * Anwendungsmenü und Tastenkürzel ohne Menü (Bauplan 9.1, Punkt 4).
 *
 * Unter Windows und Linux gibt es kein Menü mehr: Alles Wichtige steht in der Oberfläche und in der
 * Befehlspalette. Weil Electron Zoom und Entwicklerwerkzeuge nur über Menüeinträge kennt, übernimmt
 * `shortcutFor` diese Kürzel dort selbst. macOS behält ein Menü, ohne das dort weder Kopieren und
 * Einsetzen noch Beenden mit Cmd+Q funktionieren; es folgt der Sprache der Oberfläche.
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
        { role: 'about', label: t('menu.about', { app: appName }) },
        separator,
        { role: 'services', label: t('menu.services') },
        separator,
        { role: 'hide', label: t('menu.hide', { app: appName }) },
        { role: 'hideOthers', label: t('menu.hideOthers') },
        { role: 'unhide', label: t('menu.showAll') },
        separator,
        { role: 'quit', label: t('menu.quit', { app: appName }) },
      ],
    },
    {
      label: t('menu.edit'),
      submenu: [
        { role: 'undo', label: t('menu.undo') },
        { role: 'redo', label: t('menu.redo') },
        separator,
        { role: 'cut', label: t('menu.cut') },
        { role: 'copy', label: t('menu.copy') },
        { role: 'paste', label: t('menu.paste') },
        { role: 'selectAll', label: t('menu.selectAll') },
      ],
    },
    {
      label: t('menu.view'),
      submenu: [
        { role: 'zoomIn', label: t('menu.zoomIn') },
        { role: 'zoomOut', label: t('menu.zoomOut') },
        { role: 'resetZoom', label: t('menu.actualSize') },
        separator,
        { role: 'togglefullscreen', label: t('menu.fullscreen') },
        { role: 'toggleDevTools', label: t('menu.devTools') },
      ],
    },
    {
      label: t('menu.window'),
      submenu: [
        { role: 'minimize', label: t('menu.minimize') },
        { role: 'zoom', label: t('menu.zoom') },
        separator,
        { role: 'front', label: t('menu.bringAllToFront') },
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
