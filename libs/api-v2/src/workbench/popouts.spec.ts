import { describe, expect, it, vi } from 'vitest';
import { Popouts, type PopoutEvent } from './popouts';

describe('Popouts', () => {
  it('meldet Fenster beim Öffnen und Schließen und kennt die offenen', () => {
    const popouts = new Popouts();
    const events: PopoutEvent[] = [];
    const off = popouts.on((event) => events.push(event));
    const window = {} as Window;
    const attached = popouts.attach('a', window);
    expect([...popouts.list()]).toEqual([['a', window]]);
    attached.dispose();
    attached.dispose();
    expect(popouts.list().size).toBe(0);
    expect(events).toEqual([
      { type: 'open', id: 'a', window },
      { type: 'close', id: 'a', window },
    ]);
    off.dispose();
    popouts.attach('b', window);
    expect(events).toHaveLength(2);
  });

  it('hält mit einem fehlerhaften Zuhörer die übrigen nicht auf', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const popouts = new Popouts();
    const listener = vi.fn();
    popouts.on(() => {
      throw new Error('kaputt');
    });
    popouts.on(listener);
    popouts.attach('a', {} as Window);
    expect(listener).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
