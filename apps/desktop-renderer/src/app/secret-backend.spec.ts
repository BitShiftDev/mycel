import { SECRET_CHANNELS } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import { IpcSecretBackend } from './secret-backend';

function setup(persistent: boolean) {
  const invoke = vi.fn(async (channel: string, _payload?: unknown) =>
    channel === SECRET_CHANNELS.load
      ? { persistent, secrets: persistent ? { token: 'alt' } : {} }
      : undefined,
  );
  const warn = vi.fn();
  const backend = new IpcSecretBackend(() => ({ ipcRenderer: { invoke } }), '/vault', warn);
  return { backend, invoke, warn };
}

describe('IpcSecretBackend', () => {
  it('liest nach load() synchron und schreibt über den Main-Prozess', async () => {
    const { backend, invoke, warn } = setup(true);
    await backend.load();
    expect(backend.get('token')).toBe('alt');
    backend.set('token', 'neu');
    expect(backend.get('token')).toBe('neu');
    expect(invoke).toHaveBeenLastCalledWith(SECRET_CHANNELS.set, {
      vault: '/vault',
      id: 'token',
      value: 'neu',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('warnt ohne Schlüsselbund genau einmal und schreibt nicht', async () => {
    const { backend, invoke, warn } = setup(false);
    await backend.load();
    backend.set('a', '1');
    backend.set('b', '2');
    expect(backend.ids()).toEqual(['a', 'b']);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
