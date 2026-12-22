import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Neue und klassische Oberfläche: Ein bestehender Vault behält sein Aussehen, bis der Nutzer
 * umschaltet. Die mitgelieferten Schriften laden aus der App, und ein Community-Theme bekommt die
 * klassische Palette, für die es gemacht ist.
 */
test('Oberfläche lässt sich umschalten und weicht einem Theme', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-design-'));
  try {
    const theme = path.join(root, '.obsidian', 'themes', 'Probe');
    await mkdir(theme, { recursive: true });
    await writeFile(path.join(theme, 'theme.css'), 'body { --probe-theme: 1px; }');
    await writeFile(
      path.join(theme, 'manifest.json'),
      JSON.stringify({ name: 'Probe', version: '1.0.0' }),
    );
    await writeFile(path.join(root, 'Start.md'), '# Willkommen');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Start.md"]').waitFor();

    const body = window.locator('body');
    const background = () =>
      body.evaluate((el) => getComputedStyle(el).getPropertyValue('--color-base-00').trim());
    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Darstellung' }).click();
    await settings.getByLabel('Farbschema').selectOption('light');
    const design = settings.getByLabel('Oberfläche', { exact: true });
    await expect(design).toHaveValue('classic');
    const classicBackground = await background();

    await design.selectOption('mycel');
    await expect(body).toHaveClass(/mycel-design/);
    expect(await background()).not.toBe(classicBackground);
    await expect
      .poll(() =>
        window.evaluate(() =>
          [...document.fonts].some(
            (font) => font.family.includes('Figtree') && font.status === 'loaded',
          ),
        ),
      )
      .toBe(true);

    await settings.getByLabel('Theme', { exact: true }).selectOption('Probe');
    await expect(body).not.toHaveClass(/mycel-design/);
    expect(await background()).toBe(classicBackground);

    await expect
      .poll(async () =>
        JSON.parse(
          await readFile(path.join(root, '.mycel', 'appearance.json'), 'utf8').catch(() => '{}'),
        ),
      )
      .toEqual({ theme: 'moonstone', mycelDesign: 'mycel', cssTheme: 'Probe' });
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
