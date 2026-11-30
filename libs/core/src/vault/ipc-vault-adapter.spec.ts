import { describe, expect, it, vi } from 'vitest';
import { IpcVaultAdapter } from './ipc-vault-adapter';
import { isVaultMethod, VAULT_CHANNELS, VAULT_METHODS } from './vault-ipc';

describe('IpcVaultAdapter', () => {
  it('sends every call over the vault call channel', async () => {
    const invoke = vi.fn(async () => 'Inhalt');
    const adapter = new IpcVaultAdapter(invoke);

    await expect(adapter.read('Notiz.md')).resolves.toBe('Inhalt');
    await adapter.rename('a.md', 'b/a.md');

    expect(invoke.mock.calls).toEqual([
      [VAULT_CHANNELS.call, 'read', ['Notiz.md']],
      [VAULT_CHANNELS.call, 'rename', ['a.md', 'b/a.md']],
    ]);
  });

  it('covers every method in the IPC contract', () => {
    const adapter = new IpcVaultAdapter(async () => undefined);
    for (const method of VAULT_METHODS) expect(typeof adapter[method]).toBe('function');
  });

  it('passes errors from the main process through', async () => {
    const adapter = new IpcVaultAdapter(async () => {
      throw new Error('Datei "x.md" fehlt.');
    });
    await expect(adapter.read('x.md')).rejects.toThrow('Datei "x.md" fehlt.');
  });
});

describe('isVaultMethod', () => {
  it('accepts only adapter methods', () => {
    expect(isVaultMethod('read')).toBe(true);
    expect(isVaultMethod('constructor')).toBe(false);
    expect(isVaultMethod('__proto__')).toBe(false);
    expect(isVaultMethod(42)).toBe(false);
  });
});
