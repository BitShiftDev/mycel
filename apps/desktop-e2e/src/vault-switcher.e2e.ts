import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Der Wechsler führt von einem Vault in den anderen und zurück. Ungespeichertes landet dabei im
 * alten Vault, auch wenn im neuen eine Datei gleichen Namens liegt.
 */
test('der Vault-Wechsler sichert den alten Vault und öffnet den anderen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const first = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-eins-'));
  const second = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-zwei-'));
  const choose = (folder: string) =>
    app.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [chosen],
      })) as unknown as typeof dialog.showOpenDialog;
    }, folder);
  try {
    await writeFile(path.join(first, 'Notiz.md'), 'eins');
    await writeFile(path.join(second, 'Notiz.md'), 'zwei');

    await choose(first);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const switcher = window.locator('.workspace-drawer-vault-switcher');
    await expect(switcher).toContainText(path.basename(first));
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
    await editor.click();
    await window.keyboard.press('Control+End');
    await window.keyboard.type(' getippt');

    await choose(second);
    await switcher.click();
    await window.getByRole('menuitem', { name: 'Anderen Ordner öffnen …' }).click();
    await expect(switcher).toContainText(path.basename(second));
    expect(await readFile(path.join(first, 'Notiz.md'), 'utf8')).toBe('eins getippt');
    expect(await readFile(path.join(second, 'Notiz.md'), 'utf8')).toBe('zwei');

    // Zurück über die Liste, ohne Dialog.
    await switcher.click();
    await window.locator('.menu .menu-item', { hasText: path.basename(first) }).click();
    await expect(switcher).toContainText(path.basename(first));
    await expect(editor).toHaveText('eins getippt');

    // Mit zugeklappter Seitenleiste übernehmen die Knöpfe in der Ribbon-Leiste.
    const ribbonSettings = window.locator('.workspace-ribbon [aria-label="Einstellungen"]');
    await expect(ribbonSettings).toBeHidden();
    await window.getByRole('button', { name: 'Linke Seitenleiste ausblenden' }).click();
    await ribbonSettings.click();
    await expect(window.locator('.modal.mod-settings')).toBeVisible();
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(first, { recursive: true, force: true });
    await rm(second, { recursive: true, force: true });
  }
});
