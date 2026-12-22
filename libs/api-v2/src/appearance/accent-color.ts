/** Farbton, Sättigung und Helligkeit, wie sie `--accent-h`, `--accent-s` und `--accent-l` erwarten. */
export interface AccentHsl {
  /** 0–359 */
  readonly h: number;
  /** 0–100 */
  readonly s: number;
  /** 0–100 */
  readonly l: number;
}

/**
 * Zerlegt eine Akzentfarbe `#rrggbb` in HSL. Die Basispalette leitet den Akzent aus drei
 * Variablen ab (Bauplan 7, „Farbrollen“), deshalb setzt die Darstellung genau diese.
 */
export function hexToHsl(hex: string): AccentHsl | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return null;
  const [r, g, b] = match.slice(1).map((part) => Number.parseInt(part, 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const delta = max - min;
  let h = 0;
  let s = 0;
  if (delta > 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h: Math.round(h) % 360, s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** Umkehrung von {@link hexToHsl}, für den Farbwähler, der nur `#rrggbb` versteht. */
export function hslToHex({ h, s, l }: AccentHsl): string {
  const sat = s / 100;
  const light = l / 100;
  const chroma = (1 - Math.abs(2 * light - 1)) * sat;
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = light - chroma / 2;
  const sector = Math.floor((((h % 360) + 360) % 360) / 60);
  const [r, g, b] = (
    [
      [chroma, x, 0],
      [x, chroma, 0],
      [0, chroma, x],
      [0, x, chroma],
      [x, 0, chroma],
      [chroma, 0, x],
    ] as const
  )[sector] ?? [0, 0, 0];
  const channel = (value: number) =>
    Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

type Rgb = readonly [r: number, g: number, b: number];

/** Kanäle 0–255 einer Farbe `#rrggbb`. */
export function hexToRgb(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return null;
  return match.slice(1).map((part) => Number.parseInt(part, 16)) as unknown as Rgb;
}

export function rgbToHex(rgb: Rgb): string {
  return `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
}

/** Relative Helligkeit nach WCAG, 0 (schwarz) bis 1 (weiß). */
function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrast zweier Farben `#rrggbb` nach WCAG, 1 bis 21; `null`, wenn eine keine Farbe ist. */
export function contrastRatio(first: string, second: string): number | null {
  const [a, b] = [hexToRgb(first), hexToRgb(second)];
  if (!a || !b) return null;
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/** Unterhalb dieser relativen Helligkeit (WCAG) ist weiße Schrift besser lesbar als dunkle. */
const LIGHT_TEXT_BELOW = 0.2;

/** Ob Schrift auf der Farbe `#rrggbb` hell sein muss, um lesbar zu bleiben. */
export function needsLightText(hex: string): boolean {
  const rgb = hexToRgb(hex);
  return rgb !== null && luminance(rgb) < LIGHT_TEXT_BELOW;
}
