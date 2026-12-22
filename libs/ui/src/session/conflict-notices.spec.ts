import type { Workspace } from '@mycel/api-v2';
import { keepMine, MemoryVaultAdapter, Vault } from '@mycel/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conflictNotices } from './conflict-notices';

beforeEach(() => document.body.replaceChildren());
afterEach(() => document.body.replaceChildren());

describe('conflictNotices', () => {
  it('nennt beide Dateien und öffnet die Kopie daneben', async () => {
    const vault = new Vault(new MemoryVaultAdapter({ 'Ordner/Notiz.md': 'fremd' }), {
      device: 'Laptop',
    });
    await vault.load();
    const openFileOrSystem = vi.fn(async () => null);
    const workspace = { openFileOrSystem } as unknown as Workspace;
    const stop = conflictNotices(vault, workspace, document, (error) => expect.fail(String(error)));

    const save = (text: string) =>
      vault.reconcile(vault.getFile('Ordner/Notiz.md')!, (disk) => keepMine('alt', text, disk!));
    await save('eigen');

    const notice = document.querySelector('.notice');
    expect(notice?.textContent).toContain('„Notiz“ wurde auch außerhalb von Mycel geändert');
    expect(notice?.textContent).toContain('„Notiz (Konflikt, Laptop, ');
    notice?.querySelector<HTMLButtonElement>('.notice-action')?.click();
    const copy = vault.files().find((file) => file.basename.includes('Konflikt'));
    expect(openFileOrSystem).toHaveBeenCalledWith(copy?.path, 'split');

    stop();
    await save('noch einmal');
    expect(document.querySelectorAll('.notice')).toHaveLength(0);
  });
});
