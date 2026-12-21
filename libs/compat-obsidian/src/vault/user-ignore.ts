/** Bereits übersetzte Ausdrücke je Filtertext; die Liste ändert sich selten, Abfragen sind häufig. */
const patterns = new Map<string, RegExp | null>();

/**
 * Ob `path` unter einen der Filter aus `userIgnoreFilters` fällt. Ein Eintrag der Form
 * `/Ausdruck/Schalter` ist ein regulärer Ausdruck, jeder andere ein Anfang des Pfads
 * (`Archiv/` trifft alles im Ordner, `Archiv` auch `Archiv alt.md`). Ungültige Ausdrücke und
 * Werte, die kein Text sind, treffen nichts. Eigene Regel nach der Beschreibung der Einstellung in
 * der Hilfe; Differenztests (Bauplan 10, Schritt 3) prüfen sie.
 */
export function isIgnoredPath(path: string, filters: unknown): boolean {
  if (!Array.isArray(filters)) return false;
  return filters.some((filter) => {
    if (typeof filter !== 'string' || filter === '') return false;
    const pattern = patternOf(filter);
    if (pattern === undefined) return path.startsWith(filter);
    return pattern !== null && pattern.test(path);
  });
}

/** Der Ausdruck zu `/…/`, `null` bei einem ungültigen, `undefined` bei einem schlichten Pfad. */
function patternOf(filter: string): RegExp | null | undefined {
  const match = /^\/(.+)\/([a-z]*)$/.exec(filter);
  if (!match) return undefined;
  if (!patterns.has(filter)) {
    let pattern: RegExp | null = null;
    try {
      // Ohne `g` und `y`: Sie machen `test` zustandsbehaftet.
      pattern = new RegExp(match[1]!, match[2]!.replace(/[gy]/g, ''));
    } catch {
      pattern = null;
    }
    patterns.set(filter, pattern);
  }
  return patterns.get(filter);
}
