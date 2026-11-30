import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 5, P1: Vault über die Oberfläche öffnen, Dateibaum in der linken Seitenleiste, Notiz im
 * Tab öffnen, Änderungen auf der Festplatte sehen und das Layout in `.mycel/` speichern.
 */
test('Dateibaum öffnet Notizen in Tabs und folgt der Festplatte', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-workspace-'));
  try {
    await mkdir(path.join(root, 'Projekte'));
    await writeFile(path.join(root, 'Projekte', 'Plan.md'), '# Plan\n\nErster Schritt');
    await writeFile(path.join(root, 'Start.md'), 'Willkommen');

    // Statt des Ordnerdialogs liefert der Main-Prozess den Test-Vault.
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    await expect(explorer.locator('.tree-item-self')).toHaveText(['Projekte', 'Start']);

    await explorer.getByRole('button', { name: 'Projekte' }).click();
    await explorer.locator('[data-path="Projekte/Plan.md"]').click();

    const main = window.locator('.workspace-split.mod-root');
    const preview = main.locator('.workspace-leaf:not([hidden]) .mycel-note-preview');
    await expect(preview).toHaveText('# Plan\n\nErster Schritt');
    await expect(main.locator('.workspace-tab-header.is-active')).toContainText('Plan');

    await writeFile(path.join(root, 'Projekte', 'Plan.md'), '# Plan\n\nZweiter Schritt');
    await expect(preview).toContainText('Zweiter Schritt');

    await writeFile(path.join(root, 'Neu.md'), '');
    await expect(explorer.locator('[data-path="Neu.md"]')).toBeVisible();

    await expect
      .poll(async () =>
        readFile(path.join(root, '.mycel', 'workspace.json'), 'utf8').catch(() => ''),
      )
      .toContain('Projekte/Plan.md');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
