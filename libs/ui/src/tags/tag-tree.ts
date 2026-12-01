/** Ein Tag in der Übersicht, mit verschachtelten Tags (`#a/b` unter `#a`). */
export interface TagNode {
  /** Voller Tag mit Raute, etwa `#projekt/alpha`; jeder Teil wie zuerst gefunden geschrieben. */
  readonly tag: string;
  /** Letzter Teil, etwa `alpha`. */
  readonly name: string;
  /** Notizen mit diesem Tag oder einem darunter verschachtelten. */
  readonly count: number;
  readonly children: readonly TagNode[];
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Schlüssel eines Tags ohne Raute, ohne Rücksicht auf Groß- und Kleinschreibung. */
function keyOf(tag: string): string {
  return tag.replace(/^#/, '').toLowerCase();
}

/**
 * Baut die Tag-Übersicht (Bauplan 5, P2: Tags) aus den Tags je Notiz. Schreibweisen, die sich
 * nur in Groß- und Kleinschreibung unterscheiden, sind ein Tag; jede Notiz zählt je Tag einmal,
 * auch für die übergeordneten Tags. Geschwister sind natürlich nach Namen sortiert.
 */
export function buildTagTree(notes: Iterable<readonly string[]>): TagNode[] {
  const spelling = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const tags of notes) {
    const seen = new Set<string>();
    for (const tag of tags) {
      const parts = tag.replace(/^#/, '').split('/');
      for (let depth = 1; depth <= parts.length; depth++) {
        const prefix = parts.slice(0, depth).join('/');
        if (prefix === '' || prefix.endsWith('/')) continue;
        const key = prefix.toLowerCase();
        if (!spelling.has(key)) spelling.set(key, parts[depth - 1] ?? '');
        seen.add(key);
      }
    }
    for (const key of seen) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const childrenOf = new Map<string, string[]>();
  for (const key of counts.keys()) {
    const slash = key.lastIndexOf('/');
    const parent = slash === -1 ? '' : key.slice(0, slash);
    const list = childrenOf.get(parent);
    if (list) list.push(key);
    else childrenOf.set(parent, [key]);
  }
  // Der volle Tag setzt sich aus den Teilen der Eltern zusammen, damit ein Zweig einheitlich
  // geschrieben ist, auch wenn Notizen den Elternteil verschieden schreiben.
  const build = (parent: string, parentTag: string): TagNode[] =>
    (childrenOf.get(parent) ?? [])
      .map((key) => {
        const name = spelling.get(key) ?? key.slice(key.lastIndexOf('/') + 1);
        const tag = parentTag === '' ? `#${name}` : `${parentTag}/${name}`;
        return { tag, name, count: counts.get(key) ?? 0, children: build(key, tag) };
      })
      .sort((a, b) => collator.compare(a.name, b.name));
  return build('', '');
}

/** Ob eine Notiz mit diesen Tags unter `tag` fällt, selbst oder über einen verschachtelten Tag. */
export function hasTag(tags: readonly string[], tag: string): boolean {
  const wanted = keyOf(tag);
  return tags.some((candidate) => {
    const key = keyOf(candidate);
    return key === wanted || key.startsWith(`${wanted}/`);
  });
}
