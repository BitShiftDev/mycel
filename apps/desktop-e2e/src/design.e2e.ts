import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { designOffer, expect, test } from './fixtures';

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

/**
 * Navigation und „Umfeld“: Ein bestehender Vault wird einmal gefragt. Danach stehen links die
 * beschriftete Navigation samt Dateibaum und Ribbon-Knöpfen in einer Spalte und rechts das Umfeld;
 * der Weg zurück stellt den alten Aufbau her.
 */
test('Neue Oberfläche ansehen, mit der Navigation arbeiten und zurückwechseln', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-navigation-'));
  try {
    await mkdir(path.join(root, '.mycel'), { recursive: true });
    await writeFile(
      path.join(root, '.mycel', 'bookmarks.json'),
      JSON.stringify({ items: [{ type: 'file', path: 'Ziel.md', ctime: 1 }] }),
    );
    await writeFile(path.join(root, 'Start.md'), '# Willkommen\n\nSiehe [[Ziel]].');
    await writeFile(path.join(root, 'Ziel.md'), '# Angekommen\n\n## Abschnitt\n\nText.');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    const offer = designOffer(window);
    await window.removeLocatorHandler(offer);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const tree = window.locator('.mod-left-split .nav-files-container');
    await tree.locator('[data-path="Start.md"]').waitFor();
    const navigation = window.locator('.mycel-navigation');
    const ribbon = window.locator('.workspace-ribbon.mod-left');
    await expect(navigation).toHaveCount(0);
    await expect(ribbon.locator('.mycel-ribbon-more')).toBeHidden();

    await offer.getByRole('button', { name: 'Ansehen' }).click();
    await expect(navigation).toBeVisible();
    const context = window.locator('.workspace-leaf-content[data-type="mycel-context"]');
    await expect(context).toBeVisible();

    // Navigation, Dateibaum und Ribbon-Leiste bilden eine Spalte.
    const [top, middle, bottom] = await Promise.all(
      [navigation, window.locator('.mod-left-split > .workspace-tabs'), ribbon].map((part) =>
        part.boundingBox(),
      ),
    );
    if (!top || !middle || !bottom) throw new Error('Ein Teil der Navigation fehlt.');
    expect(top.x).toBe(0);
    expect(bottom.x).toBe(0);
    expect(bottom.width).toBe(top.width);
    expect(middle.y).toBeGreaterThanOrEqual(top.y + top.height);
    expect(bottom.y).toBeGreaterThanOrEqual(middle.y + middle.height);

    await navigation.getByRole('button', { name: 'Ziel' }).click();
    await expect(window.locator('.workspace-tab-header.mod-active')).toContainText('Ziel');
    await expect(context.getByText('Abschnitt')).toBeVisible();
    for (const section of ['my-mini-map', 'my-backlink-pane']) {
      await expect(context.locator(section).getByText('Start', { exact: true })).toBeVisible();
    }

    const graph = ribbon.locator('[aria-label="Graph öffnen"]');
    await expect(graph).toBeHidden();
    await ribbon.locator('.mycel-ribbon-more').click();
    await expect(graph).toBeVisible();
    await ribbon.locator('.mycel-ribbon-more').click();
    await expect(graph).toBeHidden();

    await navigation.getByRole('button', { name: 'Suchen' }).click();
    // Das Suchfeld wird beim ersten Öffnen nachgeladen; vorher getippte Zeichen kämen nicht an.
    await expect(window.locator('.mycel-search-field .prompt-input')).toBeFocused();
    await window.keyboard.type('Willkommen');
    await expect(
      window.locator('.mycel-search-field .suggestion-item', { hasText: 'Start' }).first(),
    ).toBeVisible();
    await window.keyboard.press('Escape');

    await window.locator('.notice-action', { hasText: 'Zurück' }).click();
    await expect(navigation).toHaveCount(0);
    await expect(context).toHaveCount(0);
    await expect(graph).toBeVisible();
    await expect(offer).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/** „Neu“ führt direkt ins Schreiben, und was dabei erscheint, ist im hellen Modus lesbar. */
test('„Neu“ setzt den Cursor in die Notiz, Tooltips und Live Preview sind lesbar', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-new-note-'));
  try {
    await mkdir(path.join(root, '.mycel'));
    await writeFile(path.join(root, '.mycel', 'appearance.json'), '{ "mycelDesign": "mycel" }');
    await window.emulateMedia({ colorScheme: 'light' });
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const navigation = window.locator('.mycel-navigation');
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');

    await navigation.getByRole('button', { name: 'Neu', exact: true }).click();
    await expect(editor).toBeFocused();
    await window.keyboard.type('> Zitat');
    await window.keyboard.press('Control+End');
    await window.keyboard.press('Enter');
    await window.keyboard.press('Enter');
    await window.keyboard.type('\n---\n\nEnde');
    await expect(editor.locator('.HyperMD-quote').first()).toHaveText('Zitat');
    await expect(editor.locator('.HyperMD-hr')).toHaveText('');

    // Auch über die Palette, die den Fokus beim Schließen sonst zurückgibt.
    await window.keyboard.press('Control+P');
    await expect(window.locator('.prompt-input')).toBeFocused();
    await window.keyboard.type('Neue Notiz');
    await window.locator('.prompt .suggestion-item', { hasText: 'Neue Notiz' }).first().click();
    await expect(window.locator('.workspace-tab-header.mod-active')).toContainText('Unbenannt 1');
    await expect(editor).toBeFocused();

    // Im hellen Modus ist die Fläche des Tooltips dunkel, die Schrift also weiß.
    await window.locator('.mod-left-split .nav-header [aria-label="Neuer Ordner"]').hover();
    await expect(window.locator('body > .tooltip')).toHaveCSS('color', 'rgb(255, 255, 255)');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
