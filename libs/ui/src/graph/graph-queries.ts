import { signal } from '@angular/core';
import { SearchQueryError, type SearchHit } from '@mycel/core';
import { t } from '@mycel/i18n';

export type GraphQueryResult = { readonly paths: ReadonlySet<string> } | { readonly error: string };

/** Sucht im Index; in der App `VaultSearch.search`. */
export type GraphSearch = (query: string) => Promise<readonly SearchHit[]>;

/**
 * Suchabfragen des Graphen (Filter und Farbgruppen) über die Volltextsuche (Bauplan 5, P4). Fasst
 * schnelle Änderungen zusammen und ersetzt die Ergebnisse erst, wenn alle Abfragen eines Laufs
 * beantwortet sind; überholte Läufe verfallen. Solange `pending` gilt, zeigt der Graph den
 * letzten Stand statt kurz alles.
 */
export class GraphQueries {
  readonly results = signal<ReadonlyMap<string, GraphQueryResult>>(new Map());
  readonly pending = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private run = 0;
  private queries: readonly string[] = [];

  constructor(
    private readonly search: () => GraphSearch | null,
    private readonly delayMs = 250,
  ) {}

  /**
   * Setzt die Abfragen; leere fallen weg. Ohne `refresh` passiert nichts, wenn sich nichts
   * geändert hat; mit `refresh` wird neu gesucht, etwa nach Änderungen im Vault.
   */
  update(queries: readonly string[], refresh = false): void {
    const unique = [...new Set(queries.map((query) => query.trim()).filter(Boolean))];
    const same =
      unique.length === this.queries.length &&
      unique.every((query, i) => query === this.queries[i]);
    if (same && !refresh) return;
    this.queries = unique;
    if (this.timer) clearTimeout(this.timer);
    if (unique.length === 0) {
      this.run++;
      this.pending.set(false);
      this.results.set(new Map());
      return;
    }
    // Nur neue Abfragen sperren den Graph; ein Auffrischen läuft im Hintergrund.
    if (!same) this.pending.set(true);
    this.timer = setTimeout(() => void this.execute(unique), this.delayMs);
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.run++;
  }

  private async execute(queries: readonly string[]): Promise<void> {
    this.timer = null;
    const run = ++this.run;
    const search = this.search();
    const entries = await Promise.all(
      queries.map(async (query): Promise<[string, GraphQueryResult]> => {
        if (!search) return [query, { error: t('graph.noSearch') }];
        try {
          const hits = await search(query);
          return [query, { paths: new Set(hits.map((hit) => hit.path)) }];
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return [
            query,
            {
              error:
                error instanceof SearchQueryError
                  ? message
                  : t('search.failed', { reason: message }),
            },
          ];
        }
      }),
    );
    if (run !== this.run) return;
    this.results.set(new Map(entries));
    this.pending.set(false);
  }
}
