import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const FILES = {
  '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
  '.mycel/templates.json': JSON.stringify({ folder: 'Vorlagen' }),
  'Vorlagen/Steckbrief.md': 'Fundort: Buchenwald',
  'Hut.md':
    '---\nart: Pilz\n---\nDer Hut schützt die Lamellen.\nEr öffnet sich spät.\n\n| Teil | Farbe |\n| --- | --- |\n| Ring | weiß |\n\nEnde.\n',
};

/** Der ganze Weg: in den Einstellungen anlegen, in der Notiz benutzen, auch in Zellen. */
test('Eigene Knöpfe in der Formatierungsleiste', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-own-buttons-'));
  const note = () => readFile(path.join(root, 'Hut.md'), 'utf8');
  try {
    for (const [file, content] of Object.entries(FILES)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), content);
    }
    await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.mod-root .mycel-today')).toBeVisible();
    await window.keyboard.press('Control+o');
    await window.locator('.mycel-search-field .prompt-input').fill('Hut');
    await window.keyboard.press('Enter');
    const bar = window.getByRole('toolbar', { name: 'Formatierung' });
    const button = (name: string) => bar.getByRole('button', { name, exact: true });
    const modal = window.locator('.mod-settings');
    const dialog = window.locator('.mycel-button-dialog');
    const rows = modal.locator('.mycel-toolbar-list > .setting-item');
    await expect(bar).toBeVisible();

    // Ein Befehl mit Icon kommt sofort in die Leiste.
    await window.keyboard.press('Control+,');
    await modal.getByRole('tab', { name: 'Formatierungsleiste' }).click();
    await modal.getByRole('button', { name: 'Befehl hinzufügen …' }).click();
    await window.locator('.prompt-input').fill('Vorlage einf');
    await window.screenshot({ path: 'test-results/own-command-picker.png' });
    await window.keyboard.press('Enter');
    await expect(rows.last()).toContainText('Vorlage einfügen');
    await expect(rows.last()).toBeInViewport();

    // Ein Befehl ohne Icon fragt danach.
    await modal.getByRole('button', { name: 'Befehl hinzufügen …' }).click();
    await window.locator('.prompt-input').fill('Vorherige tägliche Notiz öffnen');
    await window.keyboard.press('Enter');
    await expect(dialog).toContainText('Symbol für „Vorherige tägliche Notiz öffnen“');
    await dialog.getByRole('radio', { name: 'Stern' }).press('ArrowRight');
    await expect(dialog.getByRole('radio', { name: 'Stecknadel' })).toBeChecked();
    await window.screenshot({ path: 'test-results/own-icon-dialog.png' });
    await dialog.getByRole('button', { name: 'Übernehmen' }).click();
    await expect(rows.last()).toContainText('Vorherige tägliche Notiz öffnen');

    // Bausteine: einer aus einem Beispiel, einer von Hand.
    await modal.getByRole('button', { name: 'Baustein hinzufügen …' }).click();
    await dialog.getByLabel('Beginnen mit').selectOption({ label: 'Hinweiskasten' });
    await window.screenshot({ path: 'test-results/own-snippet-dialog.png' });
    await window.keyboard.press('Control+Enter');
    await expect(rows.last()).toContainText('Hinweiskasten');
    await modal.getByRole('button', { name: 'Baustein hinzufügen …' }).click();
    await dialog.getByLabel('Name').fill('Taste');
    await dialog.getByLabel('Text davor').fill('<kbd>');
    await dialog.getByLabel('Text danach').fill('</kbd>');
    await dialog.getByRole('radio', { name: 'Blitz' }).click();
    await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(rows.last()).toContainText('Taste');
    await window.screenshot({ path: 'test-results/own-settings.png' });
    await window.emulateMedia({ colorScheme: 'dark' });
    await modal.getByRole('button', { name: '„Hinweiskasten“ bearbeiten' }).click();
    await window.screenshot({ path: 'test-results/own-snippet-dialog-dark.png' });
    await window.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await window.screenshot({ path: 'test-results/own-settings-dark.png' });
    await window.emulateMedia({ colorScheme: 'light' });
    await window.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    // Direkt nach dem Öffnen landet eine Vorlage im Text, nicht vor den Eigenschaften.
    await button('Vorlage einfügen').click();
    await window.locator('.prompt-input').fill('Steck');
    await window.keyboard.press('Enter');
    await expect.poll(note).toContain('---\nart: Pilz\n---\nFundort: BuchenwaldDer Hut');
    await window.keyboard.press('Control+z');
    await expect.poll(note).toBe(FILES['Hut.md']);

    // Über zwei Zeilen: Jede steht danach im Kasten.
    await window.getByText('Der Hut schützt').click();
    await window.keyboard.press('Home');
    await window.keyboard.press('Shift+ArrowDown');
    await window.keyboard.press('Shift+End');
    await button('Hinweiskasten').click();
    await expect
      .poll(note)
      .toContain(
        '---\n\n> [!note] Hinweis\n> Der Hut schützt die Lamellen.\n> Er öffnet sich spät.\n\n| Teil',
      );
    await window.keyboard.press('Control+End');
    await window.screenshot({ path: 'test-results/own-callout.png' });

    // In einer Zelle geht nur, was in eine Zeile passt.
    await window.locator('.table-cell', { hasText: 'weiß' }).click();
    await window.keyboard.press('End');
    await window.keyboard.press('Shift+Home');
    await expect(button('Hinweiskasten')).toHaveAttribute('aria-disabled', 'true');
    await expect(button('Vorlage einfügen')).toHaveAttribute('aria-disabled', 'true');
    await button('Taste').click();
    await expect(button('Taste')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(note).toMatch(/\| <kbd>weiß<\/kbd> +\|/);
    await window.screenshot({ path: 'test-results/own-cell.png' });
    await button('Taste').click();
    await expect.poll(note).toMatch(/\| weiß +\|/);

    // Ein Baustein ist auch ein Befehl.
    await window.getByText('Ende.').dblclick({ position: { x: 12, y: 12 } });
    await window.keyboard.press('Control+p');
    await window.locator('.prompt-input').fill('Taste');
    await window.keyboard.press('Enter');
    await expect.poll(note).toContain('<kbd>Ende</kbd>.');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
