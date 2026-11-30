import { describe, expect, it, vi } from 'vitest';
import { Emitter } from './emitter';

describe('Emitter', () => {
  it('delivers events until the listener unsubscribes', () => {
    const emitter = new Emitter<number>();
    const seen: number[] = [];
    const off = emitter.on((value) => seen.push(value));

    emitter.emit(1);
    off();
    off();
    emitter.emit(2);

    expect(seen).toEqual([1]);
    expect(emitter.listenerCount).toBe(0);
  });

  it('keeps delivering when one listener throws', () => {
    const onError = vi.fn();
    const emitter = new Emitter<string>(onError);
    const seen: string[] = [];
    emitter.on(() => {
      throw new Error('kaputt');
    });
    emitter.on((value) => seen.push(value));

    emitter.emit('a');

    expect(seen).toEqual(['a']);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'kaputt' }));
  });

  it('does not call listeners added while emitting in the same round', () => {
    const emitter = new Emitter<number>();
    const late = vi.fn();
    emitter.on(() => emitter.on(late));

    emitter.emit(1);
    expect(late).not.toHaveBeenCalled();
    emitter.emit(2);
    expect(late).toHaveBeenCalledWith(2);
  });
});
