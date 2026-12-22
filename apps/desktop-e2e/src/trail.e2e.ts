import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { testPdf } from './test-pdf';

async function openVault(
  app: ElectronApplication,
  window: Page,
  root: string,
  design: 'classic' | 'mycel',
): Promise<void> {
  await mkdir(path.join(root, '.mycel'), { recursive: true });
  await writeFile(
    path.join(root, '.mycel', 'appearance.json'),
    JSON.stringify({ mycelDesign: design }),
  );
  await writeFile(path.join(root, 'Skript.pdf'), testPdf(4));
  await writeFile(
    path.join(root, 'Modul.md'),
    '# Modul\n\n| Termin | Unterlagen |\n| --- | --- |\n| 7 | [[Mitschrift]] |\n\nDazu [[Übung]].',
  );
  await writeFile(path.join(root, 'Mitschrift.md'), '# Mitschrift\n\nSiehe [[Skript.pdf#page=3]].');
  await writeFile(path.join(root, 'Übung.md'), '# Übung\n\nZurück zu [[Modul]].');
  await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [vaultRoot],
    })) as unknown as typeof dialog.showOpenDialog;
  }, root);
  await window.getByRole('button', { name: 'Vault öffnen …' }).click();
  await window.locator('.mod-left-split [data-path="Modul.md"]').click();
}

/** Titel der offenen Spalten, von links nach rechts. */
const columns = (window: Page) =>
  window.locator('.mod-root .workspace-leaf:visible .view-header-title');

const strips = (window: Page) => window.locator('.mod-root .mycel-trail-strip');

/** Ein Link im Text oder in einer Tabelle der offenen Spalten. */
const link = (window: Page, text: string) =>
  window
    .locator('.mod-root .workspace-leaf:visible')
    .locator('.cm-hmd-internal-link, .cm-table-widget a.internal-link')
    .filter({ hasText: text })
    .last();

/**
 * Der Pfad der neuen Oberfläche: Links öffnen als Spalte daneben, ältere Dateien werden zu Streifen.
 * Hier zählt das echte Layout, das jsdom nicht hat: Breiten, Ziehen der Grenze und das PDF, das sich
 * seiner Spalte anpasst.
 */
test('Links öffnen Notizen und PDFs nebeneinander', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-trail-'));
  try {
    await openVault(app, window, root, 'mycel');
    await link(window, 'Mitschrift').click();
    await expect(columns(window)).toHaveText(['Modul', 'Mitschrift']);
    await expect(strips(window)).toHaveCount(0);

    await link(window, 'Skript.pdf').click();
    await expect(columns(window)).toHaveText(['Mitschrift', 'Skript']);
    await expect(strips(window)).toHaveText(['Modul']);
    const pdf = window.locator('.mod-root .workspace-leaf-content[data-type="pdf"]:visible');
    await expect(pdf.locator('.pdf-page-input')).toHaveValue('3');

    // Die Spalten teilen sich die Fläche, ohne sich zu überlappen, und das PDF folgt der Grenze.
    const boxes = async () => {
      const leaves = await window.locator('.mod-root .workspace-leaf:visible').all();
      return Promise.all(leaves.map(async (leaf) => (await leaf.boundingBox())!));
    };
    const [left, right] = await boxes();
    if (!left || !right) throw new Error('Eine Spalte fehlt.');
    expect(Math.abs(left.width - right.width)).toBeLessThan(3);
    expect(right.x).toBeGreaterThanOrEqual(left.x + left.width - 1);
    const pageWidth = async () =>
      (await pdf.locator('.pdf-page, .page').first().boundingBox())?.width ?? 0;
    const before = await pageWidth();
    const y = left.y + left.height / 2;
    await window.mouse.move(right.x, y);
    await window.mouse.down();
    await window.mouse.move(right.x - 150, y, { steps: 5 });
    await window.mouse.up();
    await expect.poll(pageWidth).toBeGreaterThan(before + 100);

    // Ein Streifen holt seine Datei zurück; der Weg nach rechts bleibt stehen.
    await strips(window).click();
    await expect(columns(window)).toHaveText(['Modul', 'Mitschrift']);
    await expect(strips(window)).toHaveText(['Skript']);

    // Auf schmaler Fläche bleibt nur die aktive Spalte.
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setContentSize(900, 700),
    );
    await expect(columns(window)).toHaveText(['Modul']);
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900),
    );
    await expect(columns(window)).toHaveText(['Modul', 'Mitschrift']);

    // Eine andere Abzweigung ersetzt alles rechts davon, der Dateibaum beginnt neu.
    await link(window, 'Übung').click();
    await expect(columns(window)).toHaveText(['Modul', 'Übung']);
    await expect(strips(window)).toHaveCount(0);
    await window.locator('.mod-left-split [data-path="Mitschrift.md"]').click();
    await expect(columns(window)).toHaveText(['Mitschrift']);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Ein Link, an dem man schreibt, bleibt Text', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-trail-edit-'));
  try {
    await openVault(app, window, root, 'mycel');
    await window.locator('.mod-left-split [data-path="Übung.md"]').click();
    const editor = window.locator('.mod-root .workspace-leaf:visible .cm-content');
    await editor.locator('.cm-line', { hasText: 'Zurück zu' }).click({ position: { x: 5, y: 8 } });
    await window.keyboard.press('End');
    await window.keyboard.press('ArrowLeft');
    await expect(editor).toContainText('[[Modul]]');
    await link(window, 'Modul').click();
    await window.keyboard.type('X');
    await expect(columns(window)).toHaveText(['Übung']);
    await expect(editor).toContainText(/\[\[M?o?d?u?l?X/);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Klassisch bleibt es bei Tabs', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-trail-classic-'));
  try {
    await openVault(app, window, root, 'classic');
    await expect(columns(window)).toHaveText(['Modul']);
    // Ein Klick setzt den Cursor in den Link, wie bisher.
    await link(window, 'Übung').click();
    await expect(window.locator('.mod-root .workspace-leaf:visible .cm-content')).toContainText(
      '[[Übung]]',
    );
    await expect(columns(window)).toHaveText(['Modul']);
    await expect(strips(window)).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
