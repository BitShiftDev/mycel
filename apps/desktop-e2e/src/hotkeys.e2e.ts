import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Eigene Tastenkürzel (Bauplan 6.2, Stufe 3: `hotkeys.json`): Ein Kürzel aus
 * `.obsidian/hotkeys.json` wirkt nach dem Öffnen, ein im Tab „Tastenkürzel“ aufgenommenes wirkt
 * sofort und landet in `.mycel/hotkeys.json`, Obsidians Datei bleibt unberührt.
 */
test('Tastenkürzel aus hotkeys.json und aus den Einstellungen wirken', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-hotkeys-'));
  try {
    const config = path.join(root, '.obsidian');
    await mkdir(config, { recursive: true });
    const obsidianHotkeys = JSON.stringify({
      'theme:use-dark': [{ modifiers: ['Mod', 'Alt'], key: 'D' }],
    });
    await writeFile(path.join(config, 'hotkeys.json'), obsidianHotkeys);
    await writeFile(path.join(config, 'appearance.json'), JSON.stringify({ theme: 'moonstone' }));
    await writeFile(path.join(root, 'Start.md'), 'Willkommen');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const body = window.locator('body');
    await expect(body).toHaveClass(/theme-light/);
    await expect(window.locator('.nav-file-title', { hasText: 'Start' })).toBeVisible();

    // Kürzel aus Obsidians Datei.
    await window.keyboard.press('Control+Alt+D');
    await expect(body).toHaveClass(/theme-dark/);

    // Im Tab ein neues aufnehmen.
    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Tastenkürzel' }).click();
    await settings
      .getByRole('searchbox', { name: 'Befehle oder Kürzel suchen' })
      .fill('farbschema');
    const dark = settings.locator('[data-command-id="theme:use-dark"]');
    await expect(dark.locator('.setting-hotkey')).toHaveText(['Strg+Alt+D']);
    const light = settings.locator('[data-command-id="theme:use-light"]');
    await light
      .getByRole('button', { name: 'Kürzel für Helles Farbschema verwenden hinzufügen' })
      .click();
    await expect(light.locator('.setting-hotkey.mod-active')).toBeFocused();
    await window.keyboard.press('L');
    await expect(light.locator('.setting-item-error')).toContainText('geht nicht allein');
    await window.keyboard.press('Control+Alt+L');
    await expect(light.locator('.setting-hotkey')).toHaveText(['Strg+Alt+L']);

    // Escape schließt den Dialog, das neue Kürzel wirkt.
    await window.keyboard.press('Escape');
    await expect(settings).toBeHidden();
    await window.keyboard.press('Control+Alt+L');
    await expect(body).toHaveClass(/theme-light/);

    await expect
      .poll(async () =>
        JSON.parse(
          await readFile(path.join(root, '.mycel', 'hotkeys.json'), 'utf8').catch(() => '{}'),
        ),
      )
      .toEqual({ 'theme:use-light': [{ modifiers: ['Mod', 'Alt'], key: 'L' }] });
    expect(await readFile(path.join(config, 'hotkeys.json'), 'utf8')).toBe(obsidianHotkeys);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
