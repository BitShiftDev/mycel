/**
 * @mycel/icons: das eigene Icon-Set als Daten (Bauplan 8.1). Ohne Abhängigkeiten; die Registry
 * dazu ist `IconRegistry` in API v2.
 */
import { ICON_ALIASES, ICON_SHAPES, ICON_SVG_OPEN } from './icon-set.generated';

export { ICON_ALIASES };

/** Formen aus `icon-set.generated.ts`: Von einem `<path>` steht dort nur der Pfad. */
function unpackShapes(shapes: string): string {
  return shapes
    .split('|')
    .map((shape) => (shape.startsWith('<') ? shape : `<path d="${shape}"/>`))
    .join('');
}

/**
 * Name → SVG-Quelltext. Das Modul speichert das bei allen Icons gleiche `<svg>`-Element nur
 * einmal; hier wird es wieder um die Formen gelegt.
 */
export const ICON_SOURCES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(ICON_SHAPES).map(([name, shapes]) => [
    name,
    `${ICON_SVG_OPEN}${unpackShapes(shapes)}</svg>`,
  ]),
);

/**
 * Alle Icons samt Aliasen als Paare aus Name und SVG-Quelltext, zum Füllen einer `IconRegistry`.
 * Aliase stehen als eigene Einträge darin, damit `setIcon('cross')` dasselbe zeichnet wie `x`.
 */
export function mycelIconEntries(): [string, string][] {
  const entries = Object.entries(ICON_SOURCES);
  for (const [alias, name] of Object.entries(ICON_ALIASES)) {
    const source = ICON_SOURCES[name];
    if (source !== undefined) entries.push([alias, source]);
  }
  return entries;
}
