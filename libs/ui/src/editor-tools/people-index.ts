import {
  parseFrontMatterAliases,
  type CachedMetadata,
  type MetadataCache,
  type Vault,
  type VaultFile,
} from '@mycel/api-v2';
import { peopleIn, personOf, type Person } from '../folder-page/task-people';

/** Jemand, den es im Vault schon gibt. */
export interface KnownPerson extends Person {
  /** Zusätzliche Namen aus den Eigenschaften der Notiz. */
  readonly aliases: readonly string[];
  /** In wie vielen Aufgaben die Person steht. */
  readonly count: number;
}

// check:texts Daten: Ordner im Vault, in denen zu jeder Person eine Notiz liegt.
const FOLDERS = new Set(['personen', 'people', 'kontakte', 'contacts', 'team']);

/** Ob eine Notiz für eine Person steht: Sie heißt `@…` oder liegt in einem Ordner wie „Personen“. */
export function isPersonNote({ basename, parent }: VaultFile): boolean {
  return basename.startsWith('@') || FOLDERS.has(parent?.name.toLowerCase() ?? '');
}

/** Wie viele Notizen gleichzeitig gelesen werden. */
const BATCH = 16;

/**
 * Wer im Vault vorkommt: in Aufgaben, auch erledigten, und mit einer eigenen Notiz. Gelesen wird
 * eine Notiz nur neu, wenn der Index sie neu eingelesen hat.
 */
export class PeopleIndex {
  private readonly known = new WeakMap<CachedMetadata, readonly Person[]>();

  constructor(
    private readonly vault: Vault,
    private readonly metadataCache: MetadataCache,
  ) {}

  /** @param isSkipped Notizen, die nicht zählen, etwa Vorlagen mit Platzhaltern. */
  async all(isSkipped: (path: string) => boolean): Promise<KnownPerson[]> {
    const notes = this.vault
      .files()
      .filter(({ path }) => path.endsWith('.md') && !isSkipped(path))
      .map((file) => ({ file, metadata: this.metadataCache.getFileCache(file) }));
    const people = new Map<string, KnownPerson>();
    for (const { file, metadata } of notes) {
      if (!isPersonNote(file)) continue;
      const person = personOf(file.basename.replace(/^@\s*/, ''), this.linkTo(file));
      const aliases = parseFrontMatterAliases(metadata?.frontmatter) ?? [];
      people.set(person.key, { ...person, aliases, count: 0 });
    }
    for (let start = 0; start < notes.length; start += BATCH) {
      const batch = notes.slice(start, start + BATCH);
      const found = await Promise.all(batch.map((note) => this.mentioned(note)));
      for (const person of found.flat()) {
        const before = people.get(person.key);
        people.set(person.key, {
          // Wer schon in Aufgaben steht, bekommt dieselbe Schreibweise.
          ...(before && before.count === 0 ? { ...before, mention: person.mention } : person),
          ...(before && before.count > 0 ? before : {}),
          aliases: before?.aliases ?? [],
          count: (before?.count ?? 0) + 1,
        });
      }
    }
    return [...people.values()];
  }

  private linkTo(file: VaultFile): string {
    const target = this.metadataCache.fileToLinktext(file, '');
    // Heißt die Notiz selbst mit `@`, gehört es in den Link.
    return file.basename.startsWith('@') ? `[[${target}]]` : `@[[${target}]]`;
  }

  private async mentioned({
    file,
    metadata,
  }: {
    readonly file: VaultFile;
    readonly metadata: CachedMetadata | null;
  }): Promise<readonly Person[]> {
    const tasks = metadata?.listItems?.filter((item) => item.task !== undefined) ?? [];
    if (!metadata || tasks.length === 0) return [];
    const known = this.known.get(metadata);
    if (known) return known;
    const source = await this.vault.cachedRead(file).catch(() => null);
    if (source === null) return [];
    const people = tasks.flatMap(({ position: { start, end } }) =>
      peopleIn(source.slice(start.offset, end.offset).split('\n')[0]!),
    );
    this.known.set(metadata, people);
    return people;
  }
}
