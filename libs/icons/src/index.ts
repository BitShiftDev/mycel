/**
 * @mycel/icons: das eigene Icon-Set als Daten (Bauplan 8.1). Ohne Abhängigkeiten; die Registry
 * dazu ist `IconRegistry` in API v2.
 */
import { ICON_ALIASES, ICON_SOURCES } from './icon-set.generated';

export { ICON_ALIASES, ICON_SOURCES };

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
