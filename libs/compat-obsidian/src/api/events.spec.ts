import { describe, expect, it, vi } from 'vitest';
import { Events } from './events';

describe('Events', () => {
  it('calls listeners with their context and stops after offref', () => {
    const events = new Events();
    const ctx = {};
    const callback = vi.fn(function (this: unknown) {
      expect(this).toBe(ctx);
    });
    const ref = events.on('change', callback, ctx);
    events.trigger('change', 1);
    events.offref(ref);
    events.trigger('change', 2);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(1);
  });

  it('lets plugins unsubscribe through ref.e, as Templater and Media Extended do', () => {
    const events = new Events();
    const callback = vi.fn();
    const ref = events.on('change', callback) as { e: Events };
    expect(ref.e).toBe(events);
    ref.e.offref(ref);
    events.trigger('change');
    expect(callback).not.toHaveBeenCalled();
  });

  it('keeps the handle empty when copied or serialized', () => {
    const ref = new Events().on('change', () => {});
    expect(Object.keys(ref)).toEqual([]);
    expect(JSON.stringify(ref)).toBe('{}');
  });
});
