/** Ergebnis von {@link mergeJson}; bei einem Konflikt steht die eigene Fassung im Wert. */
export interface JsonMergeResult {
  readonly value: unknown;
  readonly conflict: boolean;
}

type JsonObject = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Vergleicht ohne Rücksicht auf die Reihenfolge der Schlüssel; sie bedeutet in JSON nichts. */
function isSame(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => isSame(item, b[index]));
  }
  if (!isObject(a) || !isObject(b)) return a === b;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && isSame(a[key], b[key]))
  );
}

/**
 * Woran sich Einträge einer Liste wiedererkennen lassen: Text an sich selbst, etwa die Namen
 * eingeschalteter Plugins, Objekte an `id`. `null`, wenn die Liste anders aussieht oder Einträge
 * doppelt vorkommen; dann gilt sie als ein einziger Wert.
 */
function entriesOf(value: unknown): Map<string, unknown> | null {
  if (!Array.isArray(value)) return null;
  const entries = new Map<string, unknown>();
  for (const item of value as readonly unknown[]) {
    const key =
      typeof item === 'string'
        ? `text:${item}`
        : isObject(item) && typeof item['id'] === 'string'
          ? `id:${item['id']}`
          : null;
    if (key === null || entries.has(key)) return null;
    entries.set(key, item);
  }
  return entries;
}

function objectEntries(value: unknown): Map<string, unknown> | null {
  return isObject(value) ? new Map(Object.entries(value)) : null;
}

/**
 * Drei-Wege-Abgleich von JSON nach Schlüsseln, für Einstellungen: Hat jede Seite etwas anderes
 * geändert, gilt beides. Haben beide denselben Wert verschieden geändert, bleibt der eigene. `base`
 * ist `undefined`, wenn beide Seiten die Datei neu angelegt haben.
 */
export function mergeJson(base: unknown, mine: unknown, theirs: unknown): JsonMergeResult {
  let conflict = false;

  /** `undefined` heißt: Den Wert gibt es auf dieser Seite nicht. */
  const merge = (from: unknown, own: unknown, other: unknown): unknown => {
    if (isSame(own, other) || isSame(other, from)) return own;
    if (isSame(own, from)) return other;
    for (const read of [objectEntries, entriesOf]) {
      const [ownEntries, otherEntries] = [read(own), read(other)];
      if (!ownEntries || !otherEntries) continue;
      const merged = mergeEntries(read(from) ?? new Map(), ownEntries, otherEntries);
      return read === entriesOf ? merged.map(([, value]) => value) : Object.fromEntries(merged);
    }
    conflict = true;
    return own;
  };

  const mergeEntries = (
    from: ReadonlyMap<string, unknown>,
    own: ReadonlyMap<string, unknown>,
    other: ReadonlyMap<string, unknown>,
  ): [string, unknown][] =>
    [...new Set([...own.keys(), ...other.keys()])].flatMap((key): [string, unknown][] => {
      const value = merge(from.get(key), own.get(key), other.get(key));
      return value === undefined ? [] : [[key, value]];
    });

  return { value: merge(base, mine, theirs), conflict };
}
