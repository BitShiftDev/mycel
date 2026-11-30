import { describe, expect, it, vi } from 'vitest';
import { CommandRegistry, DuplicateCommandError } from './command-registry';

describe('CommandRegistry', () => {
  it('registers, lists and removes commands', () => {
    const registry = new CommandRegistry();
    const registration = registry.register({ id: 'a', name: 'A', run: () => undefined });
    registry.register({ id: 'b', name: 'B', run: () => undefined });

    expect(registry.list().map((c) => c.id)).toEqual(['a', 'b']);

    registration.dispose();
    expect(registry.get('a')).toBeUndefined();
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
