/**
 * Fensterrahmen von Mycel (Bauplan 9.1, Punkt 4): Mycel zeichnet die Kopfzeile selbst, das System
 * liefert nur noch die Fensterknöpfe als Überlagerung. Die Farben dieser Knöpfe kennt nur der
 * Renderer (Rollen des Themes), setzen kann sie nur der Main-Prozess.
 */
export const WINDOW_CHANNELS = {
  /** `invoke`: Der Renderer meldet die Farben der Fensterknöpfe, der Main-Prozess setzt sie. */
  titleBarColors: 'mycel:window:title-bar-colors',
} as const;

/**
 * Höhe der Kopfzeile in Pixeln. Gleich der Höhe der Tab-Leiste (`.workspace-tab-header-container`),
 * damit die Fensterknöpfe bündig in ihr sitzen.
 */
export const TITLE_BAR_HEIGHT = 36;

/** Farben der Fensterknöpfe als `#rrggbb`: Hintergrund und Symbole. */
export interface TitleBarColors {
  readonly color: string;
  readonly symbolColor: string;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * Prüft die Meldung des Renderers. Nur sechsstellige Hex-Werte kommen durch; alles andere gibt
 * `null`, damit der Main-Prozess nie ungeprüfte Zeichenketten an Electron weiterreicht.
 */
export function parseTitleBarColors(value: unknown): TitleBarColors | null {
  if (typeof value !== 'object' || value === null) return null;
  const { color, symbolColor } = value as Record<string, unknown>;
  if (typeof color !== 'string' || typeof symbolColor !== 'string') return null;
  if (!HEX_COLOR.test(color) || !HEX_COLOR.test(symbolColor)) return null;
  return { color, symbolColor };
}
