/**
 * Kompatibilitätsversion: die Version von `obsidian.d.ts`, gegen die die Schicht implementiert
 * ist (Bauplan 6.1, letzter Absatz). Mit dem Paket `obsidian` in package.json anheben.
 */
export const COMPAT_API_VERSION = '1.14.4';

/** Zerlegt `1.2.3` in Zahlen; fehlende oder ungültige Teile zählen als 0. */
function parts(version: string): number[] {
  return version
    .trim()
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0);
}

/** Vergleicht zwei Versionen: negativ, wenn `a` älter ist, 0 bei Gleichstand, sonst positiv. */
export function compareVersions(a: string, b: string): number {
  const left = parts(a);
  const right = parts(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** `true`, wenn die Kompatibilitätsversion mindestens `version` ist. */
export function requireApiVersion(version: string): boolean {
  return compareVersions(COMPAT_API_VERSION, version) >= 0;
}
