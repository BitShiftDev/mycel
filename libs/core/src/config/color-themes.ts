/**
 * Eigene Farbthemes, die der Nutzer in den Einstellungen anlegt. Sie liegen in
 * `.mycel/color-themes.json` und gelten wie die übrige Darstellung je Vault.
 */

/** Bereiche der App, deren Farbe ein eigenes Theme festlegen kann; zugleich die Schlüssel der Datei. */
export const COLOR_THEME_KEYS = [
  'background',
  'frame',
  'border',
  'navBackground',
  'navRaised',
  'navText',
  'navMuted',
  'text',
  'muted',
  'faint',
  'heading',
  'link',
  'highlight',
  'codeBackground',
  'accent',
  'onAccent',
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'pink',
] as const;

export type ColorThemeKey = (typeof COLOR_THEME_KEYS)[number];

/** Farben als `#rrggbb`. Was fehlt, kommt aus der eingebauten Palette. */
export type ColorThemeColors = Readonly<Partial<Record<ColorThemeKey, string>>>;

export interface ColorTheme {
  /** Bleibt beim Umbenennen gleich; `appearance.json` verweist darauf. */
  readonly id: string;
  readonly name: string;
  readonly light: ColorThemeColors;
  readonly dark: ColorThemeColors;
}

/** `#rgb` oder `#rrggbb`, sonst leer: Ein kaputter Wert soll das Theme nicht überschreiben. */
export function normalizeHexColor(value: unknown): string {
  if (typeof value !== 'string') return '';
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match?.[1]) return '';
  const digits = match[1].length === 3 ? [...match[1]].map((c) => c + c).join('') : match[1];
  return `#${digits.toLowerCase()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function colorsFromJson(json: unknown): ColorThemeColors {
  if (!isRecord(json)) return {};
  const colors: Partial<Record<ColorThemeKey, string>> = {};
  for (const key of COLOR_THEME_KEYS) {
    const color = normalizeHexColor(json[key]);
    if (color) colors[key] = color;
  }
  return colors;
}

/** Liest die Themes aus den Rohwerten der Datei; Einträge ohne ID oder Namen fallen weg. */
export function colorThemesFromJson(json: Record<string, unknown>): ColorTheme[] {
  const entries = Array.isArray(json['themes']) ? json['themes'] : [];
  const themes = new Map<string, ColorTheme>();
  for (const entry of entries) {
    if (!isRecord(entry)) continue;
    const { id, name } = entry;
    if (typeof id !== 'string' || !id || typeof name !== 'string' || !name.trim()) continue;
    if (themes.has(id)) continue;
    themes.set(id, {
      id,
      name: name.trim(),
      light: colorsFromJson(entry['light']),
      dark: colorsFromJson(entry['dark']),
    });
  }
  return [...themes.values()];
}
