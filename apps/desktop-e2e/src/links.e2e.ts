import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 5, P2: Backlinks, ausgehende Links und Tags in der rechten Seitenleiste, Seitenvorschau
 * beim Hovern über einen Link in der Leseansicht.
 */
test('Seitenleiste zeigt Backlinks, Links und Tags, Links zeigen eine Vorschau', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-links-'));
  try {
    await writeFile(path.join(root, 'Ziel.md'), '# Ziel\n\nInhalt des Ziels #projekt/alpha');
    await writeFile(path.join(root, 'Quelle.md'), 'Siehe [[Ziel]] und [[Fehlt]]. #projekt');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    const explorer = window.locator('.mod-left-split .nav-files-container');
    await explorer.locator('[data-path="Ziel.md"]').click();

    // Die rechte Seitenleiste ist anfangs zu; der Befehl aus der Palette zeigt die Backlinks.
    await window.keyboard.press('Control+P');
    await window.keyboard.type('Backlinks anzeigen');
    await window.keyboard.press('Enter');
    const right = window.locator('.workspace-split.mod-right-split');
    await expect(right).not.toHaveClass(/is-sidedock-collapsed/);
    const backlinks = right.locator('.backlink-pane');
    await expect(backlinks.locator('.search-result-file-title')).toContainText('Quelle');
    await expect(backlinks.locator('.search-result-file-matched-text')).toHaveText('[[Ziel]]');

    await explorer.locator('[data-path="Quelle.md"]').click();
    await right.locator('.workspace-tab-header', { hasText: 'Ausgehende Links' }).click();
    const outgoing = right.locator('.outgoing-link-pane');
    await expect(outgoing.locator('.tree-item-inner')).toHaveText(['Ziel', 'Fehlt']);

    await right.locator('.workspace-tab-header', { hasText: 'Tags' }).click();
    const tags = right.locator('.tag-container');
    await expect(tags.locator('.tag-pane-tag-text')).toHaveText(['projekt']);
    await expect(tags.locator('.tag-pane-tag-count')).toHaveText(['2']);

    // Leseansicht: Hovern über den Link zeigt die Notiz im Popover.
    const main = window.locator('.workspace-split.mod-root');
    await main.locator('.workspace-leaf:not([hidden]) .cm-content').click();
    await window.keyboard.press('Control+e');
    await main.locator('.markdown-reading-view a.internal-link', { hasText: 'Ziel' }).hover();
    const popover = window.locator('.popover.hover-popover');
    await expect(popover.locator('h1')).toHaveText('Ziel');
    await expect(popover).toContainText('Inhalt des Ziels');

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
