import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  IDLE_GAP_MS,
  MAX_WAIT_MS,
  MIN_GAP_MS,
  RETRY_MS,
  SyncSchedule,
  WRITING_PAUSE_MS,
} from './sync-schedule';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup() {
  let succeeds = true;
  const run = vi.fn(() => schedule.begin()(succeeds));
  const schedule: SyncSchedule = new SyncSchedule(run);
  schedule.start();
  return { schedule, run, fail: (value: boolean) => (succeeds = !value) };
}

describe('SyncSchedule', () => {
  it('wartet die Schreibpause und den Mindestabstand ab', () => {
    const { schedule, run } = setup();
    schedule.changed();
    vi.advanceTimersByTime(MIN_GAP_MS - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(schedule.hasChanges).toBe(false);

    vi.advanceTimersByTime(MIN_GAP_MS);
    schedule.changed();
    vi.advanceTimersByTime(WRITING_PAUSE_MS - 1);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('gleicht auch ab, wenn jemand ohne Pause schreibt', () => {
    const { schedule, run } = setup();
    for (let time = 0; time < MAX_WAIT_MS; time += 10_000) {
      schedule.changed();
      vi.advanceTimersByTime(10_000);
    }
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('holt ohne eigene Änderungen nur selten', () => {
    const { run } = setup();
    vi.advanceTimersByTime(IDLE_GAP_MS - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('versucht es nach Fehlern in wachsenden Abständen und sofort, wenn das Netz zurück ist', () => {
    const { schedule, run, fail } = setup();
    schedule.changed();
    fail(true);
    vi.advanceTimersByTime(MIN_GAP_MS);
    expect(run).toHaveBeenCalledTimes(1);
    expect(schedule.hasChanges).toBe(true);
    vi.advanceTimersByTime(RETRY_MS[0]!);
    expect(run).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(RETRY_MS[1]! - 1);
    expect(run).toHaveBeenCalledTimes(2);
    fail(false);
    schedule.online();
    expect(run).toHaveBeenCalledTimes(3);
    expect(schedule.hasChanges).toBe(false);
    schedule.online();
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('sieht nach, wenn das Fenster nach einer Weile wieder nach vorn kommt', () => {
    const { schedule, run } = setup();
    schedule.focused();
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(MIN_GAP_MS);
    schedule.focused();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('merkt sich Änderungen während eines Abgleichs für den nächsten', () => {
    const { schedule, run } = setup();
    schedule.changed();
    const end = schedule.begin();
    schedule.changed();
    vi.advanceTimersByTime(IDLE_GAP_MS);
    expect(run).not.toHaveBeenCalled();
    end(true);
    expect(schedule.hasChanges).toBe(true);
  });

  it('hält sich an gewählte Abstände, auch wenn sie sich zwischendurch ändern', () => {
    const run = vi.fn();
    const gaps = { min: 60 * 60_000, idle: Infinity };
    const schedule = new SyncSchedule(run, () => gaps);
    schedule.start();
    vi.advanceTimersByTime(24 * 60 * 60_000);
    expect(run).not.toHaveBeenCalled();
    schedule.start();
    schedule.changed();
    vi.advanceTimersByTime(MIN_GAP_MS * 2);
    expect(run).not.toHaveBeenCalled();
    gaps.min = MIN_GAP_MS;
    schedule.gapsChanged();
    vi.advanceTimersByTime(0);
    expect(run).toHaveBeenCalledTimes(1);
    schedule.stop();
  });

  it('tut nach dem Anhalten nichts mehr', () => {
    const { schedule, run } = setup();
    schedule.changed();
    schedule.stop();
    vi.advanceTimersByTime(IDLE_GAP_MS * 2);
    schedule.focused();
    schedule.online();
    expect(run).not.toHaveBeenCalled();
  });
});
