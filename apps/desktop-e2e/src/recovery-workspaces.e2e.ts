import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 5, P4: Dateiwiederherstellung (Snapshots in IndexedDB), gespeicherte Arbeitsbereiche
 * (Layout im laufenden Fenster ersetzen) und Note Composer. Nur hier prüfbar: die Ablage im
 * Profil und das Neuzeichnen der Angular-Shell nach einem Layoutwechsel.
 */
test('Versionen, Arbeitsbereiche und Auslagern funktionieren in der App', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-recovery-'));
  const read = (name: string) => readFile(path.join(root, name), 'utf8');
  try {
    await writeFile(path.join(root, 'Alpha.md'), 'erster Stand');
    await writeFile(path.join(root, 'Beta.md'), 'Beta');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    await explorer.locator('[data-path="Alpha.md"]').click();
    const main = window.locator('.workspace-split.mod-root');
    const editor = main.locator('.workspace-leaf:not([hidden]) .cm-content');
    await expect(editor).toHaveText('erster Stand');

    // Ändern und speichern; der Stand beim Öffnen bleibt als Version erhalten.
    await editor.click();
    await window.keyboard.press('Control+a');
    await window.keyboard.type('zweiter Stand');
    await window.keyboard.press('Control+s');
    await expect.poll(() => read('Alpha.md')).toBe('zweiter Stand');

    const ribbon = (label: string) =>
      window.locator(`.side-dock-ribbon-action[aria-label="${label}"]`);
    await ribbon('Frühere Versionen').click();
    const pane = main.locator('.mycel-recovery');
    await expect(pane.locator('.mycel-recovery-files .mycel-recovery-name')).toHaveText(['Alpha']);
    await expect(pane.locator('.mycel-recovery-text .mod-added')).toContainText('erster Stand');
    await pane.getByRole('button', { name: 'Wiederherstellen' }).click();
    await expect.poll(() => read('Alpha.md')).toBe('erster Stand');
    await window.locator('.notice-action', { hasText: 'Rückgängig' }).click();
    await expect.poll(() => read('Alpha.md')).toBe('zweiter Stand');

    // Arbeitsbereich mit zwei Tabs speichern, einen schließen, wieder laden.
    await explorer.locator('[data-path="Beta.md"]').click({ modifiers: ['Control'] });
    const headers = main.locator('.workspace-tab-header');
    const before = await headers.allTextContents();
    await ribbon('Arbeitsbereiche').click();
    const dialog = window.locator('.mycel-workspaces');
    await dialog.getByRole('textbox', { name: 'Name für die aktuelle Anordnung' }).fill('Zwei');
    await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(dialog.locator('[data-workspace="Zwei"]')).toBeVisible();
    await window.keyboard.press('Escape');
    await headers.filter({ hasText: 'Beta' }).click({ button: 'right' });
    await window.locator('.menu .menu-item', { hasText: 'Schließen' }).click();
    await expect(headers).toHaveCount(before.length - 1);

    await window.locator('.status-bar-item.plugin-workspaces').click();
    await dialog.getByRole('button', { name: 'Laden: Zwei' }).click();
    await expect(headers).toHaveText(before);
    await expect(editor).toHaveText('Beta');
    await expect(explorer.locator('[data-path="Alpha.md"]')).toBeVisible();

    // Die Auswahl über den Knopf in der Statusleiste auslagern.
    await editor.click();
    await window.keyboard.press('Control+a');
    await window.locator('.status-bar-item.plugin-note-composer').click();
    await window.locator('.prompt-input').fill('Ausgelagert');
    await window.locator('.prompt .suggestion-item', { hasText: 'Neue Notiz' }).click();
    await expect.poll(() => read('Ausgelagert.md').catch(() => '')).toBe('Beta\n');
    await expect.poll(() => read('Beta.md')).toBe('[[Ausgelagert]]');

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
