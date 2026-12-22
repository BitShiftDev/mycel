import type { Workspace } from '@mycel/api-v2';
import { keepMine, MemoryVaultAdapter, Vault } from '@mycel/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conflictNotices } from './conflict-notices';

beforeEach(() => document.body.replaceChildren());
afterEach(() => document.body.replaceChildren());

describe('conflictNotices', () => {
  it('nennt beide Dateien und zeigt beide Fassungen', async () => {
    const vault = new Vault(new MemoryVaultAdapter({ 'Ordner/Notiz.md': 'fremd' }), {
      device: 'Laptop',
    });
    await vault.load();
    const setViewState = vi.fn(async () => undefined);
    const workspace = {
      getLeavesOfType: () => [{ setViewState }],
      revealLeaf: () => undefined,
      setActiveLeaf: () => undefined,
    } as unknown as Workspace;
    const stop = conflictNotices(vault, workspace, document, (error) => expect.fail(String(error)));

    const save = (text: string) =>
      vault.reconcile(vault.getFile('Ordner/Notiz.md')!, (disk) => keepMine('alt', text, disk!));
    await save('eigen');

    const notice = document.querySelector('.notice');
    expect(notice?.textContent).toContain('„Notiz“ wurde auch außerhalb von Mycel geändert');
    expect(notice?.textContent).toContain('„Notiz (Konflikt, Laptop, ');
    notice?.querySelector<HTMLButtonElement>('.notice-action')?.click();
    const copy = vault.files().find((file) => file.basename.includes('Konflikt'));
    expect(setViewState).toHaveBeenCalledWith({
      type: 'conflicts',
      state: { path: copy?.path },
    });

    stop();
    await save('noch einmal');
    expect(document.querySelectorAll('.notice')).toHaveLength(0);
  });
});
