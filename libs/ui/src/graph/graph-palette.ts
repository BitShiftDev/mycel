import type { GraphPalette, SceneColor } from './graph-scene';

/**
 * Probe-Klassen je Farbe. Themes färben den Graph entweder über die Rollen (`--graph-node` …) oder
 * über diese Klassen mit `color` (Theme-Doku: `.graph-view.color-fill` usw.); das Standard-CSS
 * verbindet beides, gelesen wird die berechnete Farbe eines unsichtbaren Elements.
 */
const PROBE_CLASSES: Readonly<Record<keyof GraphPalette, string>> = {
  node: 'color-fill',
  focused: 'color-fill-focused',
  tag: 'color-fill-tag',
  attachment: 'color-fill-attachment',
  unresolved: 'color-fill-unresolved',
  line: 'color-line',
  highlightFill: 'color-fill-highlight',
  highlightLine: 'color-line-highlight',
  arrow: 'color-arrow',
  text: 'color-text',
};

/** Wandelt eine berechnete CSS-Farbe in RGB und Deckkraft; `null`, wenn das nicht geht. */
export type ColorConverter = (cssColor: string) => SceneColor | null;

/**
 * Wandelt über ein 1×1-Canvas: Der Browser versteht jede Schreibweise, die `getComputedStyle`
 * liefert, auch `color-mix()`-Ergebnisse in `oklab`.
 */
export function canvasColorConverter(document: Document): ColorConverter {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return (cssColor) => {
    if (!context) return null;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = cssColor;
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
    return { rgb: (r << 16) | (g << 8) | b, alpha: a / 255 };
  };
}

const FALLBACK: SceneColor = { rgb: 0x808080, alpha: 1 };

/** Liest alle Farben des Graphen im Kontext von `host` (Theme-Klassen am `body` gelten mit). */
export function readGraphPalette(
  host: HTMLElement,
  convert: ColorConverter = canvasColorConverter(host.ownerDocument),
): GraphPalette {
  const document = host.ownerDocument;
  const view = document.defaultView;
  const container = document.createElement('div');
  container.className = 'graph-color-probes';
  container.hidden = true;
  host.append(container);
  try {
    const entries = Object.entries(PROBE_CLASSES).map(([key, className]) => {
      const probe = document.createElement('div');
      probe.className = `graph-view ${className}`;
      container.append(probe);
      const css = view?.getComputedStyle(probe).color ?? '';
      return [key, (css && convert(css)) || FALLBACK] as const;
    });
    return Object.fromEntries(entries) as unknown as GraphPalette;
  } finally {
    container.remove();
  }
}
