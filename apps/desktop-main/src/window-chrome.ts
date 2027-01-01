import {
  parseTitleBarColors,
  TITLE_BAR_HEIGHT,
  WINDOW_CHANNELS,
  type TitleBarColors,
} from '@mycel/core';

/**
 * Farben des Fensters und seiner Knöpfe beim ersten Start, bis der Renderer die des Themes meldet;
 * danach beginnt Mycel mit den zuletzt gemeldeten (`WindowColorsFile`). Sie entsprechen
 * `--background-secondary` und `--text-muted` der neuen Oberfläche (`waldboden.css`, hell und
 * dunkel), in der die Startseite ohne Vault steht.
 */
export const FALLBACK_TITLE_BAR_COLORS: Readonly<Record<'light' | 'dark', TitleBarColors>> = {
  light: { color: '#f0f5ee', symbolColor: '#57675d' },
  dark: { color: '#111713', symbolColor: '#a3b2a7' },
};

/** Rahmenoptionen eines Fensters; ein Ausschnitt von Electrons `BrowserWindowConstructorOptions`. */
export interface ChromeWindowOptions {
  /** Fläche des Fensters, bis die Seite ihr erstes Bild hat; ohne sie ist es so lange weiß. */
  backgroundColor: string;
  titleBarStyle: 'hidden';
  titleBarOverlay?: { color: string; symbolColor: string; height: number };
  trafficLightPosition?: { x: number; y: number };
}

/**
 * Fenster ohne Systemleiste (Bauplan 9.1, Punkt 4): Mycel zeichnet die Kopfzeile selbst, die
 * Tab-Leiste dient als Ziehfläche. Unter Windows und Linux sitzen die Fensterknöpfe als
 * Überlagerung oben rechts (Farben aus dem Theme), unter macOS bleiben die Ampelknöpfe links.
 */
export function chromeWindowOptions(
  platform: NodeJS.Platform,
  colors: TitleBarColors,
): ChromeWindowOptions {
  if (platform === 'darwin') {
    return {
      backgroundColor: colors.color,
      titleBarStyle: 'hidden',
      // Mittig in der 36 px hohen Leiste: Die Knöpfe sind 12 px hoch.
      trafficLightPosition: { x: 14, y: Math.round((TITLE_BAR_HEIGHT - 12) / 2) },
    };
  }
  return {
    backgroundColor: colors.color,
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...colors, height: TITLE_BAR_HEIGHT },
  };
}

/** Der Teil von `BrowserWindow`, den die Farbverwaltung braucht. */
export interface OverlayWindow {
  isDestroyed(): boolean;
  setTitleBarOverlay(options: { color: string; symbolColor: string; height: number }): void;
}

/** Der Teil von `ipcMain`, den die Farbverwaltung braucht. */
export interface WindowChromeIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

/**
 * Hält die Farben der Fensterknöpfe und setzt sie auf allen Fenstern, auch auf Popouts: Das Theme
 * gilt für die ganze App. Neue Fenster beginnen mit den zuletzt gemeldeten Farben.
 */
export class TitleBarTheme {
  private current: TitleBarColors;

  constructor(
    initial: TitleBarColors,
    private readonly windows: () => readonly OverlayWindow[],
    private readonly platform: NodeJS.Platform = process.platform,
    /** Bekommt jede geänderte Farbe, damit der nächste Start mit ihr beginnt. */
    private readonly remember: (colors: TitleBarColors) => void = () => undefined,
  ) {
    this.current = initial;
  }

  get colors(): TitleBarColors {
    return this.current;
  }

  /** Übernimmt neue Farben und setzt sie auf alle offenen Fenster. */
  set(colors: TitleBarColors): void {
    const { color, symbolColor } = this.current;
    this.current = colors;
    if (colors.color !== color || colors.symbolColor !== symbolColor) this.remember(colors);
    // macOS kennt keine Überlagerung; `setTitleBarOverlay` gibt es dort nicht.
    if (this.platform === 'darwin') return;
    for (const window of this.windows()) this.apply(window);
  }

  /** Setzt die aktuellen Farben auf ein einzelnes Fenster, etwa ein neues Popout. */
  apply(window: OverlayWindow): void {
    if (this.platform === 'darwin' || window.isDestroyed()) return;
    try {
      window.setTitleBarOverlay({ ...this.current, height: TITLE_BAR_HEIGHT });
    } catch {
      // Ein Fenster ohne Überlagerung (etwa ein Dialog) wirft; die Farben brauchen es nicht.
    }
  }
}

/** Nimmt die Farben der Fensterknöpfe aus dem Renderer an (`WINDOW_CHANNELS.titleBarColors`). */
export function registerWindowChromeIpc(options: {
  ipcMain: WindowChromeIpcMain;
  theme: TitleBarTheme;
}): void {
  options.ipcMain.handle(WINDOW_CHANNELS.titleBarColors, (_event, value) => {
    const colors = parseTitleBarColors(value);
    if (colors) options.theme.set(colors);
  });
}
