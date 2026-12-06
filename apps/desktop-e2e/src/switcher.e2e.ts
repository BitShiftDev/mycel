import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 5, P2: Quick Switcher und Befehlspalette über ihre Tastenkürzel, so wie Nutzer sie
 * bedienen: Datei suchen und öffnen, Notiz anlegen, Befehl ausführen.
 */
test('Quick Switcher und Befehlspalette reagieren auf ihre Kürzel', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-switcher-'));
  try {
    await mkdir(path.join(root, 'Projekte'));
    await writeFile(path.join(root, 'Projekte', 'Plan.md'), '# Plan');
    await writeFile(path.join(root, 'Start.md'), 'Willkommen');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.nav-files-container .tree-item-self')).toHaveCount(2);

    const main = window.locator('.workspace-split.mod-root');
    const prompt = window.locator('.modal-container > .prompt');

    // Datei unscharf suchen und öffnen. Der Baum steht schon, während die internen Plugins noch
    // nacheinander ihr `onLayoutReady` abarbeiten; erst danach ist der Befehl verfügbar.
    await expect(async () => {
      await window.keyboard.press('Control+O');
      await expect(prompt.locator('.prompt-input')).toBeFocused({ timeout: 500 });
    }).toPass();
    await window.keyboard.type('pln');
    await expect(prompt.locator('.suggestion-item.is-selected .suggestion-title')).toHaveText(
      'Plan',
    );
    await window.keyboard.press('Enter');
    await expect(prompt).toHaveCount(0);
    await expect(main.locator('.workspace-tab-header.is-active')).toContainText('Plan');

    // Neue Notiz mit Umschalt+Eingabe.
    await window.keyboard.press('Control+O');
    await window.keyboard.type('Ideen/Neu');
    await window.keyboard.press('Shift+Enter');
    await expect
      .poll(() => readFile(path.join(root, 'Ideen', 'Neu.md'), 'utf8').catch(() => null))
      .toBe('');
    await expect(main.locator('.workspace-tab-header.is-active')).toContainText('Neu');

    // Befehl aus der Palette ausführen; Escape schließt ohne Wirkung.
    await window.keyboard.press('Control+P');
    await window.keyboard.press('Escape');
    await expect(prompt).toHaveCount(0);
    await window.keyboard.press('Control+P');
    await window.keyboard.type('rechts teilen');
    await window.keyboard.press('Enter');
    await expect(main.locator('.workspace-tabs')).toHaveCount(2);

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
