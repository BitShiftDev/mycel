import { describe, expect, it } from 'vitest';
import { mergeText } from '../merge/merge-text';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import { Vault } from '../vault/vault';
import { syncVault } from './sync-vault';
import type { SyncApplied, SyncPrepared, VaultSyncTransport } from './vault-sync';

const PREPARED: SyncPrepared = { saved: 1, conflicts: [], kept: [], skipped: [] };

async function setup(apply: (adapter: MemoryVaultAdapter) => Promise<SyncApplied>) {
  const adapter = new MemoryVaultAdapter({ 'Notiz.md': 'eins\nzwei' });
  const vault = new Vault(adapter);
  await vault.load();
  const steps: string[] = [];
  const answers: ('published' | 'outdated')[] = [];
  const transport: VaultSyncTransport = {
    target: async () => ({ address: '', branch: '' }),
    prepare: async () => (steps.push('prepare'), PREPARED),
    apply: async () => (steps.push('apply'), apply(adapter)),
    publish: async () => (steps.push('publish'), answers.shift() ?? 'published'),
    unlock: async () => undefined,
  };
  return { adapter, vault, transport, steps, answers };
}

describe('syncVault', () => {
  it('hält das Speichern an, während fremde Änderungen in den Ordner kommen', async () => {
    let save: Promise<string> | null = null;
    const { adapter, vault, transport } = await setup(async (disk) => {
      save = vault.reconcile(vault.getFile('Notiz.md')!, (text) =>
        mergeText('eins\nzwei', 'eins\neigen', text!),
      );
      await new Promise((resolve) => setTimeout(resolve, 5));
      await disk.write('Notiz.md', 'fremd\nzwei');
      await disk.write('Neu.md', '');
      return {
        changes: [
          { type: 'update', path: 'Notiz.md' },
          { type: 'create', path: 'Neu.md' },
        ],
        conflicts: [],
      };
    });
    expect(await syncVault(vault, transport)).toMatchObject({ sent: 1, received: 2 });
    await save;
    expect(await adapter.read('Notiz.md')).toBe('fremd\neigen');
    expect(vault.getFile('Neu.md')).not.toBeNull();
  });

  it('beginnt von vorn, wenn ein anderes Gerät schneller war, aber nicht endlos', async () => {
    const { vault, transport, steps, answers } = await setup(async () => ({
      changes: [],
      conflicts: [],
    }));
    answers.push('outdated');
    expect((await syncVault(vault, transport))?.sent).toBe(2);
    expect(steps).toHaveLength(6);
    answers.push('outdated', 'outdated', 'outdated', 'outdated');
    await expect(syncVault(vault, transport)).rejects.toThrow('Andere Geräte');
  });

  it('bricht zwischen zwei Schritten ab, wenn der Vault zugeht', async () => {
    const { vault, transport, steps } = await setup(async () => ({ changes: [], conflicts: [] }));
    const isCancelled = () => steps.length > 0;
    expect(await syncVault(vault, transport, { isCancelled })).toBeNull();
    expect(steps).toEqual(['prepare']);
  });
});
