import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 5, P4: Die Graph-Ansicht zeichnet mit PixiJS, das Layout rechnet ein Worker. Geprüft
 * wird das echte Zusammenspiel in Electron: Canvas mit WebGL, Worker-Bundle, Klick auf einen
 * Knoten öffnet die Notiz, Einstellungen landen in `.mycel/graph.json`.
 */
test('Graph zeigt den Vault, filtert, speichert die Steuerung und öffnet Notizen per Klick', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-graph-'));
  try {
    await writeFile(path.join(root, 'Start.md'), '[[Projekt]] [[Idee]] #thema');
    await writeFile(path.join(root, 'Projekt.md'), '[[Idee]] [[Fehlt noch]]');
    await writeFile(path.join(root, 'Idee.md'), '');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.mod-left-split [data-path="Start.md"]')).toBeVisible();

    await window.locator('.side-dock-ribbon-action[aria-label="Graph öffnen"]').click();
    const graph = window.locator('.workspace-leaf-content[data-type="graph"]');
    await expect(graph.locator('.graph-status')).toContainText('4 Knoten · 4 Verbindungen');
    await expect(graph.locator('.graph-status')).not.toContainText('ordnet an', {
      timeout: 15_000,
    });
    await expect(graph.locator('canvas.graph-canvas')).toHaveAttribute('data-drawn-nodes', '4');
    await window.screenshot({ path: 'test-results/graph.png' });

    await graph.getByRole('button', { name: 'Steuerung' }).click();
    await graph.getByRole('switch', { name: 'Tags' }).click();
    await expect(graph.locator('.graph-status')).toContainText('5 Knoten · 5 Verbindungen');
    await expect
      .poll(async () =>
        JSON.parse(await readFile(path.join(root, '.mycel/graph.json'), 'utf8').catch(() => '{}')),
      )
      .toMatchObject({ showTags: true });
    await window.screenshot({ path: 'test-results/graph-controls.png' });

    // Mit Filter bleibt ein Knoten; nach dem Einpassen liegt er in der Mitte und öffnet per Klick.
    await graph
      .getByRole('searchbox', { name: 'Graph nach Suchabfrage filtern' })
      .fill('file:Idee');
    await expect(graph.locator('.graph-status')).toContainText('1 Knoten · 0 Verbindungen');
    await window.screenshot({ path: 'test-results/graph-filter.png' });
    await graph.getByRole('button', { name: 'Alles einpassen (0)' }).click();
    const box = await graph.locator('canvas.graph-canvas').boundingBox();
    if (!box) throw new Error('Canvas ohne Größe');
    await window.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(
      window.locator('.mod-root .workspace-tab-header.is-active', { hasText: 'Idee' }),
    ).toBeVisible();

    // Lokaler Graph in der rechten Seitenleiste: „Idee“ und die beiden Notizen, die darauf verweisen.
    await window.keyboard.press('Control+P');
    await window.keyboard.type('Lokalen Graph anzeigen');
    await window.keyboard.press('Enter');
    const local = window.locator('.workspace-leaf-content[data-type="localgraph"]');
    await expect(local.locator('.graph-status')).toContainText('3 Knoten · 2 Verbindungen');
    await expect(local.locator('canvas.graph-canvas')).toHaveAttribute('data-drawn-nodes', '3');
    await window.screenshot({ path: 'test-results/graph-local.png' });

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
