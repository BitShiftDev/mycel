import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 5, P3, und Bauplan 7, „Themes“: Ein Theme aus `.obsidian/themes` und Snippets aus
 * `.obsidian/snippets` greifen in der laufenden App, Änderungen auf der Festplatte ebenso, und die
 * Einstellungen landen in `.mycel/`, nicht in `.obsidian/appearance.json`.
 */
test('Themes und CSS-Snippets aus dem Vault greifen', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-themes-'));
  try {
    const config = path.join(root, '.obsidian');
    await mkdir(path.join(config, 'themes', 'Probe'), { recursive: true });
    await mkdir(path.join(config, 'snippets'), { recursive: true });
    await writeFile(
      path.join(config, 'themes', 'Probe', 'theme.css'),
      'body { --probe-theme: 1px; }',
    );
    await writeFile(
      path.join(config, 'themes', 'Probe', 'manifest.json'),
      JSON.stringify({ name: 'Probe', version: '1.0.0' }),
    );
    await writeFile(path.join(config, 'snippets', 'abstand.css'), 'body { --probe-snippet: 2px; }');
    const appearance = JSON.stringify({ theme: 'obsidian', cssTheme: 'Probe' });
    await writeFile(path.join(config, 'appearance.json'), appearance);
    await writeFile(path.join(root, 'Start.md'), 'Willkommen');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    const body = window.locator('body');
    const variable = (name: string) =>
      body.evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);
    await expect(body).toHaveClass(/theme-dark/);
    await expect.poll(() => variable('--probe-theme')).toBe('1px');

    // Bauplan 9.1, Punkt 1: Systemleisten und Formularelemente folgen dem Modus, die Rollrandleiste
    // ist schmal und kommt aus den Rollen, nicht vom System.
    const colorSchemes = () =>
      window.evaluate(() => [
        getComputedStyle(document.documentElement).colorScheme,
        getComputedStyle(document.body).colorScheme,
        getComputedStyle(document.body, '::-webkit-scrollbar').width,
      ]);
    expect(await colorSchemes()).toEqual(['dark', 'dark', '14px']);

    // Snippet in den Einstellungen einschalten.
    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Darstellung' }).click();
    await settings.getByRole('switch', { name: 'Snippet abstand' }).click();
    await expect.poll(() => variable('--probe-snippet')).toBe('2px');

    // Farbschema über die Einstellungen wechseln.
    await settings.getByLabel('Farbschema').selectOption('light');
    await expect(body).toHaveClass(/theme-light/);
    await expect.poll(colorSchemes).toEqual(['light', 'light', '14px']);

    // Ein geändertes Theme auf der Festplatte wird neu geladen.
    await writeFile(
      path.join(config, 'themes', 'Probe', 'theme.css'),
      'body { --probe-theme: 3px; }',
    );
    await expect.poll(() => variable('--probe-theme')).toBe('3px');

    expect(await readFile(path.join(config, 'appearance.json'), 'utf8')).toBe(appearance);
    await expect
      .poll(async () =>
        JSON.parse(
          await readFile(path.join(root, '.mycel', 'appearance.json'), 'utf8').catch(() => '{}'),
        ),
      )
      .toEqual({ enabledCssSnippets: ['abstand'], theme: 'moonstone' });
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
