import { describe, expect, it, vi } from 'vitest';
import { DisposableGroup, DisposeError, toDisposable } from './disposable';

describe('toDisposable', () => {
  it('runs the cleanup only once', () => {
    const cleanup = vi.fn();
    const disposable = toDisposable(cleanup);
    disposable.dispose();
    disposable.dispose();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});

describe('DisposableGroup', () => {
  it('disposes in reverse order of registration', () => {
    const order: number[] = [];
    const group = new DisposableGroup();
    group.add(() => order.push(1));
    group.add(() => order.push(2));
    group.add({ dispose: () => order.push(3) });

    group.dispose();

    expect(order).toEqual([3, 2, 1]);
    expect(group.isDisposed).toBe(true);
  });

  it('keeps going when a step fails and reports every failure', () => {
    const later = vi.fn();
    const group = new DisposableGroup();
    group.add(later);
    group.add(() => {
      throw new Error('a');
    });
    group.add(() => {
      throw new Error('b');
    });

    expect(() => group.dispose()).toThrow(DisposeError);
    expect(later).toHaveBeenCalled();
  });

  it('disposes items added after the group was disposed right away', () => {
    const group = new DisposableGroup();
    group.dispose();
    const cleanup = vi.fn();
    group.add(cleanup);
    expect(cleanup).toHaveBeenCalled();
  });
});
