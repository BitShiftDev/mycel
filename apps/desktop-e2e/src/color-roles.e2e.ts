import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 9.1, Punkt 3: Die Vorschauseite der Farbrollen listet die Rollen der Stylesheets mit
 * ihrem aktuellen Wert, findet auch Rollen von Themes und folgt dem Wechsel zwischen hell und
 * dunkel. Geöffnet wird sie über den Befehl und den Tab „Darstellung“.
 */
test('Farbrollen-Vorschau zeigt Rollen samt Werten und folgt dem Farbschema', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-color-roles-'));
  try {
    await writeFile(path.join(root, 'Notiz.md'), 'Inhalt');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.workspace')).toBeVisible();

    // Fester Ausgangspunkt, egal was das System vorgibt.
    await window.keyboard.press('Control+P');
    await window.keyboard.type('Helles Farbschema');
    await window.keyboard.press('Enter');

    // Einstieg über Einstellungen → Darstellung → Farbrollen.
    await window.keyboard.press('Control+Comma');
    await window.locator('.vertical-tab-nav-item', { hasText: 'Darstellung' }).click();
    await window.getByRole('button', { name: 'Vorschauseite der Farbrollen öffnen' }).click();

    const pane = window.locator('.mycel-color-roles');
    await expect(pane).toBeVisible();
    const item = pane
      .locator('.mycel-color-roles-item', { hasText: '--background-primary' })
      .first();
    await expect(item).toBeVisible();
    expect(await pane.locator('.mycel-color-roles-item').count()).toBeGreaterThan(50);
    // Eigene Rollen und Basispalette stehen in eigenen Gruppen.
    await expect(pane.getByRole('heading', { name: 'Eigene Rollen (Mycel)' })).toBeVisible();

    const lightValue = await item.locator('.mycel-color-roles-value').innerText();
    await window.keyboard.press('Control+P');
    await window.keyboard.type('Dunkles Farbschema');
    await window.keyboard.press('Enter');
    await expect
      .poll(() => item.locator('.mycel-color-roles-value').innerText())
      .not.toBe(lightValue);

    // Filter.
    await pane.getByRole('searchbox', { name: 'Rollen filtern' }).fill('--text-muted');
    await expect(pane.locator('.mycel-color-roles-item')).toHaveCount(1);

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
