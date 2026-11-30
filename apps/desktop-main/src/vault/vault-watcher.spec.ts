import type { VaultChange } from '@mycel/core';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toVaultChanges, watchVault, type VaultWatch } from './vault-watcher';

describe('toVaultChanges', () => {
  const root = path.resolve('/vault');

  it('makes paths vault-relative and drops duplicates', () => {
    expect(
      toVaultChanges(root, [
        { type: 'create', path: path.join(root, 'Ordner', 'a.md') },
        { type: 'create', path: path.join(root, 'Ordner', 'a.md') },
        { type: 'update', path: path.join(root, 'Ordner', 'a.md') },
      ]),
    ).toEqual([
      { type: 'create', path: 'Ordner/a.md' },
      { type: 'update', path: 'Ordner/a.md' },
    ]);
  });

  it('ignores the root itself and paths outside the vault', () => {
    expect(
      toVaultChanges(root, [
        { type: 'update', path: root },
        { type: 'create', path: path.resolve('/anderswo/a.md') },
        { type: 'create', path: path.join(root, '..Notiz.md') },
      ]),
    ).toEqual([{ type: 'create', path: '..Notiz.md' }]);
  });
});

describe('watchVault', () => {
  let root: string;
  let watch: VaultWatch | undefined;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'mycel-watch-'));
  });

  afterEach(async () => {
    await watch?.close();
    await rm(root, { recursive: true, force: true });
  });

  it('reports files created on disk and skips .git', async () => {
    const changes: VaultChange[] = [];
    watch = await watchVault(root, { onChanges: (batch) => changes.push(...batch) });

    await mkdir(path.join(root, '.git'));
    await writeFile(path.join(root, '.git', 'HEAD'), 'ref');
    await writeFile(path.join(root, 'Neu.md'), '# Neu');

    await vi.waitFor(() => expect(changes).toContainEqual({ type: 'create', path: 'Neu.md' }), {
      timeout: 5000,
    });
    expect(changes.some((change) => change.path.startsWith('.git'))).toBe(false);
  });
});
