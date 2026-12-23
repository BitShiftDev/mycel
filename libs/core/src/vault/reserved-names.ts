/** Geräte aus DOS-Zeiten; Windows liest auch `COM¹` als Anschluss. */
const DEVICE = /^(?:con|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³])$/i;

/**
 * Ob Windows eine Datei oder einen Ordner so nicht anlegen kann. Es zählt nur, was vor dem ersten
 * Punkt steht: Auch `con.md` und `NUL.tar.gz` meinen dort das Gerät. Der Vault soll sich zwischen
 * den Systemen synchronisieren lassen, deshalb gilt das überall.
 */
export function isReservedName(name: string): boolean {
  return DEVICE.test((name.split('.', 1)[0] ?? '').trim());
}

/** Macht aus einem Namen, den niemand eingetippt hat, einen erlaubten: `CON` wird zu `CON_`. */
export function avoidReservedName(name: string): string {
  if (!isReservedName(name)) return name;
  const dot = name.indexOf('.');
  return dot < 0 ? `${name}_` : `${name.slice(0, dot)}_${name.slice(dot)}`;
}
