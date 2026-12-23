import { PacedUpdates } from './paced-updates';

/** Zählt Meldungen; jede plant wie Angular ein Zeichnen ein, das `cost` ms dauert. */
function setup(cost: number) {
  let updates = 0;
  let draws = 0;
  let planned = false;
  const paced = new PacedUpdates(() => {
    updates++;
    if (planned) return;
    planned = true;
    setTimeout(() => {
      planned = false;
      draws++;
      now += cost;
    }, 0);
  });
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  return { paced, updates: () => updates, draws: () => draws };
}

describe('PacedUpdates', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('meldet in einem kleinen Vault jede Änderung sofort', () => {
    const { paced, updates } = setup(1);
    for (let i = 1; i <= 5; i++) {
      paced.request();
      expect(updates()).toBe(i);
      vi.advanceTimersByTime(1);
    }
  });

  it('fasst Änderungen zusammen, wenn das Zeichnen dauert, und lässt keine aus', () => {
    const { paced, updates, draws } = setup(100);
    paced.request();
    expect(updates()).toBe(1);
    vi.advanceTimersByTime(1);
    for (let i = 0; i < 50; i++) paced.request();
    vi.advanceTimersByTime(390);
    expect(updates()).toBe(1);

    vi.advanceTimersByTime(20);
    expect(updates()).toBe(2);
    expect(draws()).toBe(2);
    // Danach steht nichts mehr aus.
    vi.advanceTimersByTime(5000);
    expect(updates()).toBe(2);
  });

  it('ruht höchstens zwei Sekunden', () => {
    const { paced, updates } = setup(3000);
    paced.request();
    vi.advanceTimersByTime(1);
    paced.request();
    vi.advanceTimersByTime(2001);
    expect(updates()).toBe(2);
  });

  it('meldet nach dem Schließen nichts mehr', () => {
    const { paced, updates } = setup(100);
    paced.request();
    vi.advanceTimersByTime(1);
    paced.request();
    paced.dispose();
    vi.advanceTimersByTime(5000);
    expect(updates()).toBe(1);
  });
});
