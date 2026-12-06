import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 9.1, Punkt 7: Wer über ein Icon fährt, bekommt nach kurzer Verzögerung einen Tipp mit
 * dem Namen und, wo es ein Standardkürzel gibt, mit dem Kürzel. Das gilt für Ribbon, Tab-Köpfe
 * und Icons in den Seitenleisten, ohne dass jedes Bedienelement selbst etwas tut.
 */
test('Tooltips erscheinen am Ribbon, an Tabs und mit Tastaturfokus', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-tooltips-'));
  try {
    await writeFile(path.join(root, 'Eine sehr lange Notiz.md'), 'Inhalt');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    const tooltip = window.locator('body > .tooltip');
    await expect(tooltip).toHaveCount(0);

    // Ribbon-Knopf mit Standardkürzel des Befehls.
    const graph = window.locator('.side-dock-ribbon-action[aria-label="Graph öffnen"]');
    await graph.hover();
    await expect(tooltip).toHaveCount(1);
    await expect(tooltip.locator('.tooltip-text')).toHaveText('Graph öffnen');
    await expect(tooltip.locator('.tooltip-hotkey')).toHaveText(/^(Strg\+G|⌘G)$/);
    // Rechts vom Knopf, im Fenster, ohne Mausereignisse zu fangen.
    const box = await graph.boundingBox();
    const tipBox = await tooltip.boundingBox();
    expect(tipBox!.x).toBeGreaterThanOrEqual(box!.x + box!.width);
    await expect(tooltip).toHaveCSS('pointer-events', 'none');

    // Escape schließt ihn, Wegfahren ebenfalls.
    await window.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    await window.mouse.move(600, 400);
    await graph.hover();
    await expect(tooltip).toHaveCount(1);
    await window.mouse.move(600, 400);
    await expect(tooltip).toHaveCount(0);

    // Ein Klick öffnet den Graphen und nimmt den Tooltip weg.
    await graph.hover();
    await expect(tooltip).toHaveCount(1);
    await graph.click();
    await expect(tooltip).toHaveCount(0);

    // Der Titel eines Tabs: eigener Tooltip, kein natives `title` mehr.
    const explorer = window.locator('.mod-left-split .nav-files-container');
    await explorer.locator('[data-path="Eine sehr lange Notiz.md"]').click();
    const tabTitle = window
      .locator('.workspace-tab-header-inner-title', { hasText: 'Eine sehr lange Notiz' })
      .first();
    await expect(tabTitle).not.toHaveAttribute('title', /.+/);
    await tabTitle.hover();
    await expect(tooltip.locator('.tooltip-text')).toHaveText('Eine sehr lange Notiz');

    // Tastaturfokus zeigt ihn auch: Nach einer Taste gilt der Fokus per Skript als sichtbar.
    await window.mouse.move(600, 400);
    await expect(tooltip).toHaveCount(0);
    await window.keyboard.press('Shift');
    await graph.focus();
    await expect(tooltip).toHaveCount(1);
    await expect(tooltip.locator('.tooltip-text')).toHaveText('Graph öffnen');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
