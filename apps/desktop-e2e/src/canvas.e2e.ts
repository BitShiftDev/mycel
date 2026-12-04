import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

interface CanvasFile {
  nodes: { id: string; type: string; text?: string; file?: string; x: number; y: number }[];
  edges: { fromNode: string; toNode: string }[];
}

const PLAN = {
  nodes: [
    { id: 'gruppe', type: 'group', label: 'Entwurf', x: -40, y: -60, width: 660, height: 340 },
    {
      id: 'idee',
      type: 'text',
      text: '## Idee\n\n- [ ] prüfen\n- Formel $a^2$ und [[Notiz]]',
      x: 0,
      y: 0,
      width: 260,
      height: 220,
      color: '4',
    },
    { id: 'notiz', type: 'file', file: 'Notiz.md', x: 360, y: 0, width: 220, height: 220 },
    { id: 'web', type: 'link', url: 'https://example.org/', x: 0, y: 360, width: 260, height: 120 },
  ],
  edges: [
    {
      id: 'kante',
      fromNode: 'idee',
      fromSide: 'right',
      toNode: 'notiz',
      toSide: 'left',
      label: 'führt zu',
    },
  ],
};

/**
 * Bauplan 5, P4: Canvas. Geprüft wird in Electron, was ohne Layout nicht prüfbar ist: der
 * nachgeladene Chunk, Einpassen, Zeigerzüge zum Verschieben und Verbinden, Ziehen aus dem
 * Dateibaum und das Speichern nach JSON Canvas.
 */
test('Canvas zeigt Karten, nimmt Dateien an, verbindet, löscht mit Rückgängig und speichert', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-canvas-'));
  const readCanvas = async (name: string) =>
    JSON.parse(await readFile(path.join(root, name), 'utf8')) as CanvasFile;
  try {
    await writeFile(path.join(root, 'Notiz.md'), '# Notiz\n\nInhalt der Notiz.');
    await writeFile(path.join(root, 'Plan.canvas'), JSON.stringify(PLAN));

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    await window.locator('.mod-left-split [data-path="Plan.canvas"]').click();
    const plan = window.locator('.workspace-leaf-content[data-type="canvas"]').first();
    await expect(plan.locator('.canvas-node')).toHaveCount(4);
    await expect(plan.locator('[data-node-id="notiz"]')).toContainText('Inhalt der Notiz');
    await expect(plan.locator('[data-node-id="idee"] .math mjx-container')).toBeVisible();
    // Beim Öffnen eingepasst: alle Karten liegen im sichtbaren Bereich.
    for (const id of ['gruppe', 'idee', 'notiz', 'web']) {
      await expect(plan.locator(`[data-node-id="${id}"]`)).toBeInViewport({ ratio: 1 });
    }
    await window.screenshot({ path: 'test-results/canvas.png' });

    await plan.locator('[data-node-id="notiz"]').click({ position: { x: 100, y: 150 } });
    await expect(plan.locator('.canvas-menu')).toBeVisible();
    await window.screenshot({ path: 'test-results/canvas-selection.png' });

    // Neues Canvas über die Ribbon-Leiste, Karte per Doppelklick.
    await window.locator('.side-dock-ribbon-action[aria-label="Neues Canvas anlegen"]').click();
    const fresh = window.locator('.workspace-leaf-content[data-type="canvas"]:visible');
    await expect(fresh.locator('.canvas-empty-hint')).toBeVisible();
    const area = await fresh.locator('.canvas-wrapper').boundingBox();
    if (!area) throw new Error('Canvas ohne Größe');
    await window.mouse.dblclick(area.x + area.width * 0.25, area.y + area.height * 0.3);
    await expect(fresh.locator('.canvas-node .cm-content')).toBeFocused();
    await window.keyboard.type('Hallo **Welt**');
    await window.keyboard.press('Escape');
    await expect(fresh.locator('.canvas-node strong')).toHaveText('Welt');

    // Datei aus dem Dateibaum hineinziehen.
    await window
      .locator('.mod-left-split [data-path="Notiz.md"]')
      .dragTo(fresh.locator('.canvas-wrapper'), {
        targetPosition: { x: area.width * 0.7, y: area.height * 0.5 },
      });
    await expect(fresh.locator('.canvas-node[data-node-type="file"]')).toContainText(
      'Inhalt der Notiz',
    );

    // Vom Ansatzpunkt der Textkarte auf die Dateikarte ziehen.
    const textCard = fresh.locator('.canvas-node[data-node-type="text"]');
    const fileCard = fresh.locator('.canvas-node[data-node-type="file"]');
    await textCard.hover();
    const handle = await textCard
      .locator('.canvas-node-connection-point[data-side="right"]')
      .boundingBox();
    const target = await fileCard.boundingBox();
    if (!handle || !target) throw new Error('Karte ohne Größe');
    await window.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await window.mouse.down();
    await window.mouse.move(target.x + 20, target.y + target.height / 2, { steps: 8 });
    await window.mouse.up();
    await expect(fresh.locator('.canvas-edges g[data-edge-id]')).toHaveCount(1);

    // Karte verschieben: sie rastet am Raster ein.
    const before = await textCard.boundingBox();
    if (!before) throw new Error('Karte ohne Größe');
    await window.mouse.move(before.x + 40, before.y + before.height - 20);
    await window.mouse.down();
    await window.mouse.move(before.x + 40, before.y + before.height + 130, { steps: 8 });
    await window.mouse.up();
    await expect
      .poll(async () => (await textCard.boundingBox())?.y ?? 0)
      .toBeGreaterThan(before.y + 100);
    await window.screenshot({ path: 'test-results/canvas-new.png' });

    // Entfernen ohne Rückfrage, zurück über den Hinweis.
    await window.keyboard.press('Delete');
    await expect(fresh.locator('.canvas-node')).toHaveCount(1);
    await window.locator('.notice button', { hasText: 'Rückgängig' }).click();
    await expect(fresh.locator('.canvas-node')).toHaveCount(2);
    await expect(fresh.locator('.canvas-edges g[data-edge-id]')).toHaveCount(1);

    await expect
      .poll(async () => {
        const canvas = await readCanvas('Unbenannt.canvas').catch(() => null);
        return canvas && [canvas.nodes.map((node) => node.type).sort(), canvas.edges.length];
      })
      .toEqual([['file', 'text'], 1]);
    const saved = await readCanvas('Unbenannt.canvas');
    for (const node of saved.nodes)
      expect([node.x % 20, node.y % 20].map(Math.abs)).toEqual([0, 0]);
    // Das nur geöffnete Canvas bleibt Byte für Byte, wie es war.
    expect(await readFile(path.join(root, 'Plan.canvas'), 'utf8')).toBe(JSON.stringify(PLAN));

    // Dunkles Farbschema.
    await window.keyboard.press('Control+P');
    await window.keyboard.type('Dunkles Farbschema');
    await window.keyboard.press('Enter');
    await window.locator('.mod-root .workspace-tab-header', { hasText: 'Plan' }).click();
    await expect(plan.locator('[data-node-id="idee"]')).toBeVisible();
    await window.screenshot({ path: 'test-results/canvas-dark.png' });

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
