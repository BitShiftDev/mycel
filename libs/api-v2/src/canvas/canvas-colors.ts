import type { CanvasColorValue } from '@mycel/core/canvas';
import { t } from '@mycel/i18n';

/** Die sechs Vorgaben aus JSON Canvas in der Reihenfolge ihrer Nummern, mit Namen fürs Menü. */
export const CANVAS_PRESET_COLORS: readonly (readonly [value: string, name: string])[] = [
  ['1', t('colors.red')],
  ['2', t('colors.orange')],
  ['3', t('colors.yellow')],
  ['4', t('colors.green')],
  ['5', t('colors.cyan')],
  ['6', t('colors.purple')],
];

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Eine eigene Farbe der Datei als RGB-Tripel, wie `--canvas-color` es erwartet. */
function channelsOf(color: string): string | null {
  const digits = HEX_COLOR.exec(color)?.[1];
  if (!digits) return null;
  const full = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits;
  const value = Number.parseInt(full, 16);
  return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`;
}

/**
 * Färbt ein Element nach der Farbe aus der Datei. Vorgaben bekommen eine Klasse, deren Wert aus
 * den Farbrollen kommt; eigene Farben sind Inhalt des Nutzers und stehen als Tripel am Element.
 * Unlesbare Werte bleiben ungefärbt.
 */
export function applyCanvasColor(
  el: HTMLElement | SVGElement,
  color: CanvasColorValue | undefined,
): void {
  const preset = CANVAS_PRESET_COLORS.find(([value]) => value === color)?.[0];
  const channels = preset === undefined && typeof color === 'string' ? channelsOf(color) : null;
  for (const [value] of CANVAS_PRESET_COLORS) {
    el.classList.toggle(`mod-canvas-color-${value}`, value === preset);
  }
  el.classList.toggle('is-themed', preset !== undefined || channels !== null);
  if (channels === null) el.style.removeProperty('--canvas-color');
  else el.style.setProperty('--canvas-color', channels);
}
