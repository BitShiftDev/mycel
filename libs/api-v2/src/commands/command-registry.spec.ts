import { describe, expect, it, vi } from 'vitest';
import type { Hotkey, KeyContext } from '../keymap/hotkey';
import { CommandRegistry, DuplicateCommandError } from './command-registry';

const ctrlB: Hotkey = { modifiers: ['Mod'], key: 'B' };
const altK: Hotkey = { modifiers: ['Alt'], key: 'K' };

/** Tastendruck als Kontext, ohne DOM: Buchstabe mit Strg oder Alt. */
function press(key: string, modifiers: string): KeyContext {
  return { modifiers, key: key.toLowerCase(), vkey: key };
}

describe('CommandRegistry', () => {
  it('registers, lists and removes commands', () => {
    const registry = new CommandRegistry();
    const registration = registry.register({ id: 'a', name: 'A', run: () => undefined });
    registry.register({ id: 'b', name: 'B', run: () => undefined });

    expect(registry.list().map((c) => c.id)).toEqual(['a', 'b']);

    registration.dispose();
    expect(registry.get('a')).toBeUndefined();
  });

  it('meldet, wenn Befehle dazukommen und wegfallen', () => {
    const registry = new CommandRegistry();
    const changed = vi.fn();
    const stop = registry.onChange(changed);
    const registration = registry.register({ id: 'a', name: 'A', run: () => undefined });
    expect(changed).toHaveBeenCalledTimes(1);
    registration.dispose();
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
    registry.register({ id: 'a', name: 'A', run: () => undefined });
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('rejects duplicate ids', () => {
    const registry = new CommandRegistry();
    registry.register({ id: 'a', name: 'A', run: () => undefined });
    expect(() => registry.register({ id: 'a', name: 'A2', run: () => undefined })).toThrow(
      DuplicateCommandError,
    );
  });

  it('runs only enabled commands', () => {
    const registry = new CommandRegistry();
    const run = vi.fn();
    let enabled = false;
    registry.register({ id: 'a', name: 'A', isEnabled: () => enabled, run });

    expect(registry.listEnabled()).toEqual([]);
    expect(registry.execute('a')).toBe(false);
    expect(registry.execute('missing')).toBe(false);

    enabled = true;
    expect(registry.execute('a')).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('CommandRegistry: Kürzel', () => {
  it('nimmt eigene Kürzel vor nachgemeldeten Vorgaben vor denen der Definition', () => {
    const registry = new CommandRegistry();
    registry.register({ id: 'a', name: 'A', hotkeys: [ctrlB], run: () => undefined });
    const changes = vi.fn();
    registry.onHotkeysChange(changes);

    expect(registry.hotkeysOf('a')).toEqual([ctrlB]);
    registry.setDefaultHotkeys('a', [altK]);
    expect(registry.hotkeysOf('a')).toEqual([altK]);
    expect(registry.defaultHotkeysOf('a')).toEqual([altK]);

    registry.setCustomHotkeys(new Map([['a', []]]));
    expect(registry.hotkeysOf('a')).toEqual([]);
    expect(registry.customHotkeysOf('a')).toEqual([]);

    registry.setCustomHotkeys(new Map());
    registry.setDefaultHotkeys('a', null);
    registry.setDefaultHotkeys('a', null);
    expect(registry.hotkeysOf('a')).toEqual([ctrlB]);
    expect(changes).toHaveBeenCalledTimes(4);
  });

  it('löst über die wirksamen Kürzel aus', () => {
    const registry = new CommandRegistry();
    const a = vi.fn();
    const b = vi.fn();
    registry.register({ id: 'a', name: 'A', hotkeys: [ctrlB], run: a });
    registry.register({ id: 'b', name: 'B', run: b });

    expect(registry.findByHotkey(press('B', 'Mod'), false)?.id).toBe('a');
    registry.setCustomHotkeys(new Map([['b', [ctrlB]]]));
    // Der zuletzt angemeldete gewinnt, wie bei Vorgaben.
    expect(registry.findByHotkey(press('B', 'Mod'), false)?.id).toBe('b');
    registry.setCustomHotkeys(
      new Map([
        ['a', []],
        ['b', [altK]],
      ]),
    );
    expect(registry.findByHotkey(press('B', 'Mod'), false)).toBeUndefined();
    expect(registry.findByHotkey(press('K', 'Alt'), false)?.id).toBe('b');
  });
});
