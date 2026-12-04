import { SearchQueryError, type SearchHit } from '@mycel/core';
import { GraphQueries } from './graph-queries';

const hits = (...paths: string[]): SearchHit[] =>
  paths.map((path) => ({ path, matchCount: 1, excerpts: [] }));

describe('GraphQueries', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sucht gesammelt nach kurzer Ruhe und liefert Pfade je Abfrage', async () => {
    const search = vi.fn(async (query: string) =>
      query === 'a' ? hits('A.md') : hits('B.md', 'C.md'),
    );
    const queries = new GraphQueries(() => search, 100);
    queries.update(['a', '', ' b ', 'a']);
    expect(queries.pending()).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(search.mock.calls.map(([query]) => query)).toEqual(['a', 'b']);
    expect(queries.pending()).toBe(false);
    expect(queries.results().get('b')).toEqual({ paths: new Set(['B.md', 'C.md']) });
  });

  it('meldet Syntaxfehler im Klartext und fragt Unverändertes nicht erneut', async () => {
    const search = vi.fn(async () => {
      throw new SearchQueryError('Klammer fehlt');
    });
    const queries = new GraphQueries(() => search, 0);
    queries.update(['(']);
    await vi.advanceTimersByTimeAsync(0);
    expect(queries.results().get('(')).toEqual({ error: 'Klammer fehlt' });
    queries.update(['(']);
    await vi.advanceTimersByTimeAsync(0);
    expect(search).toHaveBeenCalledTimes(1);
    queries.update(['('], true);
    expect(queries.pending()).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('verwirft überholte Läufe und leert ohne Abfragen sofort', async () => {
    let release: (value: SearchHit[]) => void = () => undefined;
    const search = vi.fn((query: string) =>
      query === 'alt'
        ? new Promise<SearchHit[]>((resolve) => (release = resolve))
        : Promise.resolve(hits('Neu.md')),
    );
    const queries = new GraphQueries(() => search, 0);
    queries.update(['alt']);
    await vi.advanceTimersByTimeAsync(0);
    queries.update(['neu']);
    await vi.advanceTimersByTimeAsync(0);
    release(hits('Alt.md'));
    await vi.advanceTimersByTimeAsync(0);
    expect([...queries.results().keys()]).toEqual(['neu']);
    queries.update([]);
    expect(queries.results().size).toBe(0);
  });
});
