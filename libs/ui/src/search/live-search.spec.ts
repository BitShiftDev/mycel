import type { SearchHit } from '@mycel/core';
import { LiveSearch } from './live-search';

const hit = (path: string): SearchHit => ({ path, matchCount: 1, excerpts: [] });

describe('LiveSearch', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fasst schnelle Anfragen zusammen und sucht nach der Ruhezeit nur einmal', async () => {
    const live = new LiveSearch({ delayMs: 200, maxWaitMs: 1000 });
    const run = vi.fn(async () => [hit('a.md')]);
    live.schedule(run);
    await vi.advanceTimersByTimeAsync(100);
    live.schedule(run);
    await vi.advanceTimersByTimeAsync(150);
    expect(run).not.toHaveBeenCalled();
    expect(live.searching()).toBe(true);
    await vi.advanceTimersByTimeAsync(50);
    expect(run).toHaveBeenCalledTimes(1);
    expect(live.hits()).toEqual([hit('a.md')]);
    expect(live.searching()).toBe(false);
  });

  it('sucht spätestens nach maxWaitMs, auch wenn ständig Neues kommt', async () => {
    const live = new LiveSearch({ delayMs: 200, maxWaitMs: 500 });
    const run = vi.fn(async () => []);
    for (let i = 0; i < 10; i++) {
      live.schedule(run);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(run.mock.calls.length).toBeGreaterThanOrEqual(1);
  });

  it('verwirft Antworten, die eine neuere Suche überholt hat', async () => {
    const live = new LiveSearch({ delayMs: 0 });
    let releaseOld: (hits: SearchHit[]) => void = () => undefined;
    live.schedule(() => new Promise((resolve) => (releaseOld = resolve)), true);
    live.schedule(async () => [hit('neu.md')], true);
    await vi.advanceTimersByTimeAsync(0);
    releaseOld([hit('alt.md')]);
    await vi.advanceTimersByTimeAsync(0);
    expect(live.hits()).toEqual([hit('neu.md')]);
  });

  it('zeigt Fehler und leert bei leerer Abfrage sofort', async () => {
    const live = new LiveSearch();
    live.schedule(async () => Promise.reject(new Error('Ungültig')), true);
    await vi.advanceTimersByTimeAsync(0);
    expect(live.error()).toBe('Ungültig');
    live.schedule(null);
    expect(live.error()).toBeNull();
    expect(live.hits()).toEqual([]);
    expect(live.searching()).toBe(false);
  });
});
