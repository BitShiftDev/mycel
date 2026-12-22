/**
 * Reine Rechnungen für die Fensterknöpfe in der Kopfzeile (Bauplan 9.1, Punkt 4), ohne DOM, damit
 * sie sich testen lassen.
 */

/** Wie viel Platz die Fensterknöpfe am linken und rechten Rand der Kopfzeile belegen (Pixel). */
export interface ControlsInsets {
  readonly start: number;
  readonly end: number;
}

export const NO_INSETS: ControlsInsets = { start: 0, end: 0 };

/** Lage eines Elements im Fenster (`getBoundingClientRect`). */
export interface BoxEdges {
  readonly top: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
}

/**
 * Ampelknöpfe von macOS: Breite samt Rand. Das Betriebssystem nennt sie nicht (die Überlagerung
 * gibt es dort nicht), der Wert passt zu `trafficLightPosition` im Main-Prozess.
 */
export const MACOS_TRAFFIC_LIGHTS_INSET = 78;

/** Toleranz in Pixeln: Ränder und Rundungen liegen gelegentlich knapp daneben. */
const EDGE_TOLERANCE = 1.5;

/**
 * Wie weit eine Tab-Leiste an beiden Seiten einrücken muss, damit die Fensterknöpfe keinen Tab
 * verdecken. Nur Leisten am oberen Fensterrand sind betroffen; ausgeblendete (Breite 0) nicht.
 * Eine Leiste, die mitten im Fenster liegt, rückt nicht ein, auch wenn sie unter den Knöpfen läge.
 */
export function controlsPadding(
  box: BoxEdges,
  windowWidth: number,
  insets: ControlsInsets,
): ControlsInsets {
  if (box.width <= 0 || box.top > EDGE_TOLERANCE) return NO_INSETS;
  // Beim Verkleinern des Fensters steht kurz ein zu großer Einzug an der Leiste und schiebt sie über
  // den Rand hinaus. Ohne die Grenze bliebe er stehen, weil er sich selbst begründet.
  const right = Math.min(box.right, windowWidth);
  return {
    start: Math.max(0, Math.round(insets.start - Math.max(0, box.left))),
    end: Math.max(0, Math.round(right - (windowWidth - insets.end))),
  };
}

/** Betriebssystem aus dem User-Agent; Themes und Plugins kennen die Klassen `mod-<system>`. */
export type DesktopPlatform = 'macos' | 'windows' | 'linux';

export function platformFromUserAgent(userAgent: string): DesktopPlatform {
  if (/Mac/i.test(userAgent) && !/Mobile/i.test(userAgent)) return 'macos';
  if (/Windows/i.test(userAgent)) return 'windows';
  return 'linux';
}

/** `#rrggbb` aus Kanalwerten von 0 bis 255. */
export function rgbToHex(red: number, green: number, blue: number): string {
  const channel = (value: number) =>
    Math.min(255, Math.max(0, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(red)}${channel(green)}${channel(blue)}`;
}
