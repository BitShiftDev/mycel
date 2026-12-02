import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const SAMPLE_PLUGIN = path.resolve(
  __dirname,
  '../../../libs/compat-obsidian/test-fixtures/sample-plugin',
);

/**
 * Bauplan 6.1 und 6.4: Ein unverändertes Plugin aus `.obsidian/plugins` läuft in der App, aber erst
 * nach ausdrücklicher Freigabe. Danach erreichen Nutzer Befehle und Einstellungs-Tab des Plugins.
 */
test('Community-Plugins laufen erst nach Freigabe', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-plugins-'));
  try {
    const pluginDir = path.join(root, '.obsidian', 'plugins', 'mycel-sample');
    await mkdir(path.dirname(pluginDir), { recursive: true });
    await cp(SAMPLE_PLUGIN, pluginDir, { recursive: true });
    await writeFile(path.join(root, '.obsidian', 'community-plugins.json'), '["mycel-sample"]');
    await writeFile(path.join(root, 'Start.md'), 'Willkommen');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    // Eingeschränkter Modus ist Standard: erst fragen, nichts laden.
    const prompt = window.locator('.modal.mycel-trust-prompt');
    await expect(prompt).toContainText('Mycel Sample');
    await prompt.getByRole('button', { name: 'Eingeschränkt bleiben' }).click();
    await expect(prompt).toHaveCount(0);
    const ribbon = window.locator('.workspace-ribbon .mycel-sample-ribbon');
    await expect(ribbon).toHaveCount(0);

    // In den Einstellungen freigeben.
    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Community-Plugins' }).click();
    await expect(settings.locator('.vertical-tab-nav-item.is-active')).toHaveText(
      'Community-Plugins',
    );
    await settings.locator('.setting-item').first().locator('.checkbox-container').click();
    await prompt.getByRole('button', { name: 'Vertrauen und aktivieren' }).click();
    await expect(ribbon).toHaveCount(1);
    await expect(window.locator('.status-bar')).toContainText('Beispiel aktiv');

    // Der Einstellungs-Tab des Plugins speichert in dessen data.json.
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Mycel Sample' }).click();
    const input = settings.getByPlaceholder('Gruß eingeben');
    await input.fill('Hallo aus dem Test');
    await expect
      .poll(() => readFile(path.join(pluginDir, 'data.json'), 'utf8').catch(() => null))
      .toContain('Hallo aus dem Test');
    await window.keyboard.press('Escape');
    await expect(settings).toHaveCount(0);

    // Befehl des Plugins über die Befehlspalette.
    await window.keyboard.press('Control+P');
    await window.keyboard.type('Gruß anzeigen');
    await window.keyboard.press('Enter');
    await expect(window.locator('.modal .mycel-sample-greeting')).toHaveText('Hallo aus dem Test');

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
