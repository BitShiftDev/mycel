import { GRAPH_NUMBER_RANGES, type GraphColor, type LocalGraphOptions } from '@mycel/core';
import { formatNumber, t } from '@mycel/i18n';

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

const asNumber = (value: number) => formatNumber(value, { maximumFractionDigits: 2 });
const asFactor = (value: number) => `${asNumber(value)}×`;

export const FILTER_TOGGLES: readonly ToggleControl[] = [
  { key: 'showTags', label: t('properties.tags'), description: t('graph.tagsHint') },
  {
    key: 'showAttachments',
    label: t('graph.attachments'),
    description: t('graph.attachmentsHint'),
  },
  {
    key: 'hideUnresolved',
    label: t('graph.onlyExisting'),
    description: t('graph.onlyExistingHint'),
  },
  { key: 'showOrphans', label: t('graph.orphans') },
];

export const LOCAL_TOGGLES: readonly ToggleControl[] = [
  { key: 'localForelinks', label: t('views.outgoingLinks') },
  { key: 'localBacklinks', label: t('graph.incomingLinks') },
  {
    key: 'localInterlinks',
    label: t('graph.neighborLinks'),
    description: t('graph.neighborLinksHint'),
  },
];

export const LOCAL_DEPTH = slider('localJumps', t('graph.depth'), (value) =>
  t('graph.steps', { count: value }),
);

export const DISPLAY_TOGGLES: readonly ToggleControl[] = [
  { key: 'showArrow', label: t('graph.arrows'), description: t('graph.arrowsHint') },
];

export const DISPLAY_SLIDERS: readonly SliderControl[] = [
  slider('textFadeMultiplier', t('graph.namesFromZoom'), (value) =>
    value < 0 ? t('graph.earlier') : value > 0 ? t('graph.later') : t('graph.normal'),
  ),
  slider('nodeSizeMultiplier', t('graph.nodeSize'), asFactor),
  slider('lineSizeMultiplier', t('graph.lineSize'), asFactor),
];

export const FORCE_SLIDERS: readonly SliderControl[] = [
  slider('centerStrength', t('graph.centerForce'), asNumber),
  slider('repelStrength', t('graph.repelForce'), asNumber),
  slider('linkStrength', t('graph.linkForce'), asNumber),
  slider('linkDistance', t('graph.linkDistance'), asNumber),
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
