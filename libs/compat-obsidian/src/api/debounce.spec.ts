import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { debounce } from './debounce';
import { compareVersions, requireApiVersion } from './version';

describe('debounce', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('calls once with the latest arguments', () => {
    const cb = vi.fn();
    const debounced = debounce(cb, 100);
    debounced('a');
    vi.advanceTimersByTime(60);
    debounced('b');
    vi.advanceTimersByTime(40);
    expect(cb).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('postpones the call with resetTimer', () => {
    const cb = vi.fn();
    const debounced = debounce(cb, 100, true);
    debounced('a');
    vi.advanceTimersByTime(60);
    debounced('b');
    vi.advanceTimersByTime(60);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40);
    expect(cb).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('supports cancel and run', () => {
    const cb = vi.fn((x: number) => x * 2);
    const debounced = debounce(cb, 100);
    debounced(1).cancel();
    vi.advanceTimersByTime(200);
    expect(cb).not.toHaveBeenCalled();

    debounced(2);
    expect(debounced.run()).toBe(4);
    vi.advanceTimersByTime(200);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

describe('versions', () => {
  it.each([
    ['1.2.3', '1.2.3', 0],
    ['1.10.0', '1.9.9', 1],
    ['0.15', '0.15.0', 0],
    ['1.4.0', '1.12.0', -1],
  ])('compareVersions(%s, %s) has sign %i', (a, b, sign) => {
    expect(Math.sign(compareVersions(a, b))).toBe(sign);
  });

  it('answers requireApiVersion against the compatibility version', () => {
    expect(requireApiVersion('1.0.0')).toBe(true);
    expect(requireApiVersion('99.0.0')).toBe(false);
  });
});
