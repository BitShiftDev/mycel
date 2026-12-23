import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const FILES = {
  '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
  '.mycel/attachments.json': JSON.stringify({ folder: 'Bilder' }),
  'Hut.md':
    '# Hut\n\nDer Hut schützt die Lamellen.\n\n| Teil | Farbe |\n| --- | --- |\n| Ring | weiß |\n\nEnde\n',
};
/** 1 × 1 Pixel. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Was erst in Electron zählt: Fokus, Auswahl in Zellen, Platz und die Dateiauswahl. */
test('Formatierungsleiste über der Notiz', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-format-toolbar-'));
  try {
    for (const [file, content] of Object.entries(FILES)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), content);
    }
    const resize = (width: number) =>
      app.evaluate(
        ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setContentSize(size, 800),
        width,
      );
    await resize(1280);
    await app.evaluate(({ dialog }, vaultRoot) => {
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
    const saved = () => readFile(path.join(root, 'Hut.md'), 'utf8');
    const bar = window.getByRole('toolbar', { name: 'Formatierung' });
    const button = (name: string) => bar.getByRole('button', { name, exact: true });
    const item = (name: string) => window.locator('.menu').getByText(name, { exact: true });
    await expect(bar).toBeVisible();

    // Auswahl formatieren; Kürzel danach treffen weiter den Text.
    await window.getByText('Lamellen').click();
    await window.keyboard.press('End');
    await window.keyboard.press('ArrowLeft');
    await window.keyboard.press('Control+Shift+ArrowLeft');
    await button('Fett').hover();
    await expect(window.locator('.tooltip')).toHaveText('FettStrg+B');
    await button('Fett').click();
    await expect(button('Fett')).toHaveAttribute('aria-pressed', 'true');
    await window.keyboard.press('Control+i');
    await expect(button('Kursiv')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(saved).toContain('die ***Lamellen***.');
    await button('Zitat').click();
    await button('Überschrift').click();
    await window.screenshot({ path: 'test-results/format-toolbar-menu.png' });
    await item('Überschrift 3').click();
    await expect.poll(saved).toContain('> ### Der Hut');

    // In einer Zelle: Auswahl per Tastatur, dann Leiste und Menü.
    await window.locator('.table-cell', { hasText: 'weiß' }).click();
    await expect(button('Aufzählung')).toHaveAttribute('aria-disabled', 'true');
    await window.keyboard.press('Shift+Home');
    await button('Markieren').click();
    await expect(button('Markieren')).toHaveAttribute('aria-pressed', 'true');
    await window.keyboard.press('ArrowRight');
    await window.keyboard.press('End');
    await expect(button('Markieren')).toHaveAttribute('aria-pressed', 'false');
    await button('Formel').click();
    await item('Formel im Text').click();
    await window.keyboard.type('x');
    await expect.poll(saved).toMatch(/\| ==weiß==\$x\$ +\|/);

    // Ein Bild vom Rechner landet im Vault und am Cursor.
    await window.getByText('Ende', { exact: true }).click();
    await window.keyboard.press('End');
    // Ein Menü lässt die Auswahl stehen, auch das der rechten Maustaste.
    await window.keyboard.press('Shift+Home');
    await window.getByText('Ende', { exact: true }).click({ button: 'right' });
    await item('Kopieren').click();
    await window.keyboard.press('ArrowRight');
    await button('Bild').click();
    const chooser = window.waitForEvent('filechooser');
    await item('Bild oder Datei vom Computer einfügen …').click();
    await (
      await chooser
    ).setFiles({ name: 'Ring.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect.poll(saved).toContain('Ende\n\n![[Ring.png]]\n');
    await expect(window.locator('.cm-preview-embed img')).toBeVisible();
    expect(await readdir(path.join(root, 'Bilder'))).toEqual(['Ring.png']);

    // Was nicht in die Breite passt, steht unter „Mehr“.
    await expect(button('Mehr')).toBeHidden();
    await resize(620);
    await expect(button('Mehr')).toBeVisible();
    await expect(button('Trennlinie einfügen')).toBeHidden();
    const box = (await bar.boundingBox())!;
    const more = (await button('Mehr').boundingBox())!;
    expect(more.x + more.width).toBeLessThanOrEqual(box.x + box.width);
    await button('Mehr').click();
    await window.screenshot({ path: 'test-results/format-toolbar-narrow.png' });
    await item('Trennlinie einfügen').click();
    await expect.poll(saved).toContain('![[Ring.png]]\n\n---\n');
    await resize(1280);
    await expect(button('Mehr')).toBeHidden();

    // In der Leseansicht fehlt die Leiste.
    await window.keyboard.press('Control+e');
    await expect(bar).toBeHidden();
    await window.keyboard.press('Control+e');
    await expect(bar).toBeVisible();
    await window.emulateMedia({ colorScheme: 'dark' });
    await window.screenshot({ path: 'test-results/format-toolbar-dark.png' });
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
