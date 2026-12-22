import type { ColorTheme, ColorThemeColors, ColorThemeKey } from '@mycel/core';
import { hexToHsl, hexToRgb, needsLightText, rgbToHex } from './accent-color';

type Scheme = 'light' | 'dark';

const BLACK = rgbToHex([0, 0, 0]);
const WHITE = rgbToHex([255, 255, 255]);

/** Bunte Farben der Palette; Callouts, Kalender, Canvas und Code leiten sich daraus ab. */
const PALETTE_KEYS = [
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'pink',
] as const satisfies readonly ColorThemeKey[];

/** Mischt `amount` (0–1) von `other` in `hex`. */
function mix(hex: string, other: string, amount: number): string {
  const [a, b] = [hexToRgb(hex), hexToRgb(other)];
  if (!a || !b) return hex;
  const channel = (at: 0 | 1 | 2) => a[at] + (b[at] - a[at]) * amount;
  return rgbToHex([channel(0), channel(1), channel(2)]);
}

/** Schwarz oder Weiß, je nachdem, was auf der Fläche besser lesbar ist. */
function readableOn(surface: string): string {
  return needsLightText(surface) ? WHITE : BLACK;
}

/**
 * Variablen eines Farbschemas. Der Nutzer wählt eine Farbe je Bereich; die Zwischenstufen der
 * Palette (Hover, stärkere Ränder) entstehen daraus, und Schrift auf einer neuen Fläche wird
 * lesbar, solange er sie nicht selbst wählt. Alles andere bleibt bei der eingebauten Palette.
 */
function variables(colors: ColorThemeColors, scheme: Scheme): [name: string, value: string][] {
  const out: [string, string][] = [];
  const set = (name: string, value: string | undefined) => {
    if (value) out.push([name, value]);
  };
  const away = scheme === 'light' ? BLACK : WHITE;

  const { background, frame, border, accent, link, navBackground } = colors;
  if (background) {
    set('--color-base-00', background);
    set('--color-base-05', mix(background, away, 0.03));
  }
  if (frame) {
    set('--color-base-10', frame);
    set('--color-base-20', mix(frame, away, 0.05));
  }
  if (border) {
    set('--color-base-25', border);
    set('--color-base-30', mix(border, away, 0.06));
    set('--color-base-35', mix(border, away, 0.14));
    set('--color-base-40', mix(border, away, 0.26));
  }
  set('--color-base-50', colors.faint);
  set('--color-base-60', colors.muted);
  set('--color-base-100', colors.text);

  const hsl = accent ? hexToHsl(accent) : null;
  if (accent && hsl) {
    set('--accent-h', String(hsl.h));
    set('--accent-s', `${hsl.s}%`);
    set('--accent-l', `${hsl.l}%`);
  }
  const onAccent = colors.onAccent ?? (accent && readableOn(accent));
  set('--text-on-accent', onAccent);
  // Klassisch folgt die Schrift auf Rot und auf Tooltips der auf dem Akzent. Hier hängt sie nur an
  // der eigenen Fläche: am Rot und, für Tooltips, an der Textfarbe, aus der ihre Fläche entsteht.
  const onPalette = onAccent && (scheme === 'light' ? WHITE : BLACK);
  set('--mycel-text-on-error', colors.red ? readableOn(colors.red) : onPalette);
  set('--mycel-text-on-message', colors.text ? readableOn(colors.text) : onPalette);

  if (link) {
    set('--text-accent', link);
    set('--text-accent-hover', mix(link, away, 0.25));
  }
  set('--text-highlight-bg', colors.highlight);
  set('--code-background', colors.codeBackground);

  for (const key of PALETTE_KEYS) {
    const rgb = hexToRgb(colors[key] ?? '');
    if (rgb) set(`--color-${key}-rgb`, rgb.join(', '));
  }

  set('--mycel-nav-background', navBackground);
  const onNav = navBackground && readableOn(navBackground);
  set('--mycel-nav-raised', colors.navRaised ?? (onNav && mix(navBackground, onNav, 0.12)));
  const navText = colors.navText ?? (onNav && mix(onNav, navBackground, 0.08));
  set('--mycel-nav-text', navText);
  set(
    '--mycel-nav-text-muted',
    colors.navMuted ?? (navText && navBackground && mix(navText, navBackground, 0.25)),
  );
  return out;
}

function schemeCss(colors: ColorThemeColors, scheme: Scheme): string {
  const declarations = variables(colors, scheme).map(([name, value]) => `  ${name}: ${value};\n`);
  // So stark wie die Regeln der Palette, aber später im Dokument: gewinnt gegen sie, nicht gegen Snippets.
  let css = declarations.length > 0 ? `body.theme-${scheme} {\n${declarations.join('')}}\n` : '';
  if (colors.heading) {
    css +=
      `:where(body.theme-${scheme}) .markdown-rendered :is(h1, h2, h3, h4, h5, h6),\n` +
      `:where(body.theme-${scheme}) .markdown-source-view .cm-header {\n` +
      `  color: ${colors.heading};\n}\n`;
  }
  return css;
}

/** Stylesheet eines eigenen Farbthemes, für helles und dunkles Farbschema. */
export function colorThemeCss(theme: ColorTheme): string {
  return schemeCss(theme.light, 'light') + schemeCss(theme.dark, 'dark');
}

/** Ob die Navigation in diesen Farben hell ist und deshalb dunkle Akzente braucht. */
export function hasLightNavigation(colors: ColorThemeColors): boolean {
  return colors.navBackground !== undefined && !needsLightText(colors.navBackground);
}
