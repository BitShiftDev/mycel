import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Die aufgeklappte Liste eines Auswahlfelds nutzt die Farbrollen statt der Farben des Systems
 * (Bauplan 7). Sie gehört damit zur Seite; Escape darf trotzdem nur sie schließen, nicht den Dialog.
 */
test('Aufgeklappte Auswahlliste folgt dem Theme und lässt den Dialog offen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-select-'));
  try {
    await mkdir(path.join(root, '.obsidian'));
    await writeFile(
      path.join(root, '.obsidian', 'appearance.json'),
      JSON.stringify({ theme: 'obsidian' }),
    );
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('body')).toHaveClass(/theme-dark/);

    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Darstellung' }).click();
    const field = settings.getByLabel('Farbschema');
    /** Hintergrund der Liste und die Rolle, die er haben soll, beide aufgelöst. */
    const colors = () =>
      field.evaluate((el) => {
        const probe = document.createElement('div');
        probe.style.background = 'var(--background-primary)';
        document.body.append(probe);
        const role = getComputedStyle(probe).backgroundColor;
        probe.remove();
        const list = getComputedStyle(el, '::picker(select)');
        return { appearance: list.appearance, matches: list.backgroundColor === role };
      });
    const styled = { appearance: 'base-select', matches: true };

    // Eine Liste des Systems hätte in der Seite keine Fläche.
    const light = field.getByRole('option', { name: 'Hell' });
    await field.click();
    await expect.poll(async () => (await light.boundingBox())?.height ?? 0).toBeGreaterThan(20);
    expect(await colors()).toEqual(styled);

    await window.keyboard.press('Escape');
    await expect(field).toBeFocused();
    await expect.poll(() => field.evaluate((el) => el.matches(':open'))).toBe(false);
    await expect(settings).toBeVisible();

    // Die Wahl zeichnet den Tab neu; der Fokus bleibt am Feld.
    await field.click();
    await light.click();
    await expect(window.locator('body')).toHaveClass(/theme-light/);
    await expect(field).toHaveValue('light');
    await expect(field).toBeFocused();
    await field.click();
    expect(await colors()).toEqual(styled);
    await window.keyboard.press('Escape');

    await window.keyboard.press('Escape');
    await expect(settings).toBeHidden();
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
