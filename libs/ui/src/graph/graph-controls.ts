import { GRAPH_NUMBER_RANGES, type GraphColor, type LocalGraphOptions } from '@mycel/core';

/**
 * Aufbau der Steuerung der Graph-Ansicht als Daten, damit das Template nur Listen zeigt. Texte und
 * Gruppierung sind eigene: Die Abschnitte heißen nach dem, was man einstellt, nicht nach der
 * Technik dahinter.
 */

type BooleanKey = {
  [K in keyof LocalGraphOptions]: LocalGraphOptions[K] extends boolean ? K : never;
}[keyof LocalGraphOptions];

type NumberKey = keyof typeof GRAPH_NUMBER_RANGES & keyof LocalGraphOptions;

export interface ToggleControl {
  readonly key: BooleanKey;
  readonly label: string;
  readonly description?: string;
}

export interface SliderControl {
  readonly key: NumberKey;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** Anzeige des Werts neben dem Regler. */
  readonly format: (value: number) => string;
}

function slider(key: NumberKey, label: string, format: (value: number) => string): SliderControl {
  return { key, label, format, ...GRAPH_NUMBER_RANGES[key] };
}

const decimal = new Intl.NumberFormat('de', { maximumFractionDigits: 2 });
const asFactor = (value: number) => `${decimal.format(value)}×`;
const asNumber = (value: number) => decimal.format(value);

export const FILTER_TOGGLES: readonly ToggleControl[] = [
  { key: 'showTags', label: 'Tags', description: 'Tags als eigene Knoten' },
  { key: 'showAttachments', label: 'Anhänge', description: 'Bilder, PDFs und andere Dateien' },
  {
    key: 'hideUnresolved',
    label: 'Nur vorhandene Notizen',
    description: 'Links auf noch nicht angelegte Notizen ausblenden',
  },
  { key: 'showOrphans', label: 'Notizen ohne Links' },
];

export const LOCAL_TOGGLES: readonly ToggleControl[] = [
  { key: 'localForelinks', label: 'Ausgehende Links' },
  { key: 'localBacklinks', label: 'Eingehende Links' },
  {
    key: 'localInterlinks',
    label: 'Links zwischen Nachbarn',
    description: 'Auch Verbindungen, die nicht über die aktive Notiz laufen',
  },
];

export const LOCAL_DEPTH = slider('localJumps', 'Tiefe', (value) =>
  value === 1 ? '1 Schritt' : `${value} Schritte`,
);

export const DISPLAY_TOGGLES: readonly ToggleControl[] = [
  { key: 'showArrow', label: 'Pfeile', description: 'Richtung der Links zeigen' },
];

export const DISPLAY_SLIDERS: readonly SliderControl[] = [
  slider('textFadeMultiplier', 'Namen ab Zoomstufe', (value) =>
    value < 0 ? 'früher' : value > 0 ? 'später' : 'normal',
  ),
  slider('nodeSizeMultiplier', 'Knotengröße', asFactor),
  slider('lineSizeMultiplier', 'Linienstärke', asFactor),
];

export const FORCE_SLIDERS: readonly SliderControl[] = [
  slider('centerStrength', 'Zug zur Mitte', asNumber),
  slider('repelStrength', 'Abstoßung', asNumber),
  slider('linkStrength', 'Zug entlang der Links', asNumber),
  slider('linkDistance', 'Linklänge', asNumber),
];

export type SectionKey =
  'collapse-filter' | 'collapse-color-groups' | 'collapse-display' | 'collapse-forces';

/** Was „Standard wiederherstellen“ zurücksetzt: Darstellung und Kräfte, nicht Filter und Gruppen. */
export const RESETTABLE_KEYS = [
  ...DISPLAY_TOGGLES.map((control) => control.key),
  ...DISPLAY_SLIDERS.map((control) => control.key),
  ...FORCE_SLIDERS.map((control) => control.key),
] as const;

/** Farbe für `<input type="color">`: `#rrggbb`. */
export function colorToHex(color: GraphColor): string {
  return `#${color.rgb.toString(16).padStart(6, '0')}`;
}

/** Wert eines Farbfelds als Zahl; ungültige Eingaben ergeben `null`. */
export function hexToRgb(value: string): number | null {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());
  return match?.[1] ? Number.parseInt(match[1], 16) : null;
}

/**
 * Farbe für eine neue Gruppe: reihum aus dem Farbkreis, damit Gruppen unterscheidbar starten.
 * Es sind Nutzerdaten (wie in `graph.json`), keine Farben der Oberfläche.
 */
export function nextGroupColor(index: number): GraphColor {
  const hue = (index * 137.508) % 360;
  return { rgb: hslToRgb(hue, 0.6, 0.55), a: 1 };
}

function hslToRgb(hue: number, saturation: number, lightness: number): number {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lightness - chroma / 2;
  const [r, g, b] =
    hue < 60
      ? [chroma, x, 0]
      : hue < 120
        ? [x, chroma, 0]
        : hue < 180
          ? [0, chroma, x]
          : hue < 240
            ? [0, x, chroma]
            : hue < 300
              ? [x, 0, chroma]
              : [chroma, 0, x];
  const channel = (value: number) => Math.round((value + m) * 255);
  return (channel(r) << 16) | (channel(g) << 8) | channel(b);
}
