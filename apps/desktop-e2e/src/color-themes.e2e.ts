import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Eigene Farbthemes: in den Einstellungen anlegen, Farben für Hell und Dunkel festlegen und sehen,
 * dass Navigation, Flächen und Schrift in der laufenden App folgen.
 */
test('Farbtheme in den Einstellungen anlegen, für beide Farbschemas färben und löschen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-color-themes-'));
  try {
    await mkdir(path.join(root, '.mycel'), { recursive: true });
    await writeFile(
      path.join(root, '.mycel', 'appearance.json'),
      JSON.stringify({ mycelDesign: 'mycel', theme: 'moonstone' }),
    );
    await writeFile(path.join(root, 'Start.md'), '# Willkommen\n\nText.');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Start.md"]').click();

    const body = window.locator('body');
    const navigation = window.locator('.mycel-navigation');
    const background = (selector: string) =>
      window
        .locator(selector)
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor);

    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Darstellung' }).click();
    await settings.getByRole('button', { name: 'Neues Farbtheme' }).click();
    await expect(settings.getByLabel('Name des Themes')).toBeFocused();
    await window.keyboard.type('Bucht');

    // Ohne eigene Wahl zeigen die Felder, was gerade gilt.
    const hex = (name: string) => settings.getByLabel(`${name} als Farbcode`, { exact: true });
    await expect(hex('Hintergrund')).toHaveValue('#ffffff');
    await expect(hex('Hintergrund der Navigation')).toHaveValue('#1d3a2c');

    await hex('Hintergrund').fill('#eef6ff');
    await hex('Hintergrund der Navigation').fill('#cfe3f5');
    await hex('Überschriften').fill('#0b4f8a');
    // Ein Klick aus dem Feld heraus speichert und trifft den Knopf trotzdem.
    await settings.getByRole('button', { name: 'Dunkel', exact: true }).click();
    await expect(body).toHaveClass(/theme-dark/);
    await expect(hex('Hintergrund')).toHaveValue('#18201b');
    await settings.getByLabel('Akzent', { exact: true }).fill('#4aa3ff');
    await expect(hex('Akzent')).toHaveValue('#4aa3ff');

    await settings.getByRole('button', { name: 'Hell', exact: true }).click();
    await expect.poll(() => background('.workspace > .mod-left-split')).toBe('rgb(207, 227, 245)');
    expect(await background('.workspace')).toBe('rgb(238, 246, 255)');
    // Auf der hellen Navigation wird die Schrift von selbst dunkel.
    await expect(navigation).toHaveCSS('color', 'rgb(17, 18, 20)');
    await expect(navigation).toHaveCSS('color-scheme', 'light');
    await expect(window.locator('.mod-root .cm-header').first()).toHaveCSS(
      'color',
      'rgb(11, 79, 138)',
    );

    await settings.getByRole('button', { name: 'Zurück zur Darstellung' }).click();
    await expect
      .poll(async () =>
        JSON.parse(await readFile(path.join(root, '.mycel', 'color-themes.json'), 'utf8')),
      )
      .toMatchObject({
        themes: [
          {
            name: 'Bucht',
            light: { background: '#eef6ff', navBackground: '#cfe3f5', heading: '#0b4f8a' },
            dark: { accent: '#4aa3ff' },
          },
        ],
      });

    await settings.getByRole('button', { name: 'Farbtheme Bucht löschen' }).click();
    await expect.poll(() => background('.workspace')).toBe('rgb(255, 255, 255)');
    // In den Einstellungen steht der Hinweis unten, neben den Auswahllisten am rechten Rand.
    const notice = await window.locator('.notice').boundingBox();
    const dialog = await window.locator('.modal.mod-settings').boundingBox();
    const height = await window.evaluate(() => innerHeight);
    expect(notice!.y).toBeGreaterThan(height / 2);
    expect(notice!.x + notice!.width).toBeLessThan(dialog!.x + dialog!.width - 150);
    await window.locator('.notice').getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(() => background('.workspace')).toBe('rgb(238, 246, 255)');

    // Ein mitgeliefertes Theme lässt sich ohne Editor verwenden.
    await settings.getByRole('button', { name: 'Farbtheme Pergament verwenden' }).click();
    await expect.poll(() => background('.workspace')).toBe('rgb(251, 245, 230)');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
