import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { testPdf } from './test-pdf';

const MODULE = '1. Semester/Pilzkunde';

async function openVault(
  app: ElectronApplication,
  window: Page,
  root: string,
  design: 'classic' | 'mycel',
): Promise<void> {
  const write = async (file: string, content: string | Uint8Array) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  };
  await write('.mycel/appearance.json', JSON.stringify({ mycelDesign: design }));
  await write(`${MODULE}/Skripte/Pilzkunde_01_Hut.pdf`, testPdf(2));
  await write(`${MODULE}/Skripte/Pilzkunde_02_Stiel.pdf`, testPdf(2));
  await write(`${MODULE}/Skripte/Leitfaden.pdf`, testPdf(1));
  await write(`${MODULE}/Vorlesungen/1. Vorlesung 06.10.2026.md`, '- [ ] Hut skizzieren');
  await write(`${MODULE}/Vorlesungen/3. Vorlesung 20.10.2026.md`, '# Sporen');
  await write('Rezepte/Risotto.md', '# Risotto');
  await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [vaultRoot],
    })) as unknown as typeof dialog.showOpenDialog;
  }, root);
  await window.getByRole('button', { name: 'Vault öffnen …' }).click();
}

const treeRow = (window: Page, file: string) =>
  window.locator(`.mod-left-split [data-path="${file}"]`);

/**
 * Ordnerseiten der neuen Oberfläche in der echten App: Erkennung an Dateien von der Festplatte,
 * Anlegen und Zuordnen samt der Dateien, die dabei entstehen, und der Weg über die Streifen.
 */
test('Ein Ordner zeigt seine Termine und legt an, was fehlt', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-folder-'));
  try {
    await openVault(app, window, root, 'mycel');
    const page = window.locator('.mod-root .mycel-folder-page:visible');
    await treeRow(window, '1. Semester').click();
    await page.locator('.mycel-folder-card', { hasText: 'Pilzkunde' }).click();
    const rows = page.locator('.mycel-lessons tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText('Stiel');
    await expect(page).toContainText('Bis heute fehlen 2 Unterlagen.');
    await expect(page.locator('.mycel-folder-tasks')).toContainText('Hut skizzieren');
    // Der Dateibaum zeigt, wo man ist.
    await expect(treeRow(window, MODULE)).toHaveClass(/is-active/);

    // Zuordnen hält der Ordner in einer lesbaren Notiz fest.
    await page.getByRole('button', { name: '„Leitfaden“ einem Termin zuordnen' }).click();
    await window.locator('.menu-item', { hasText: 'Termin 3' }).click();
    await expect(rows.nth(2)).toContainText('PDF');
    const note = await readFile(path.join(root, MODULE, 'Termine.md'), 'utf8');
    expect(note).toContain('| 3 | 20.10.2026 |  | [[Leitfaden.pdf]] |');

    // Anlegen öffnet Skript und Notiz nebeneinander, die Seite wird zum Streifen.
    await page.getByRole('button', { name: 'Mitschrift zu Termin 2 anlegen' }).click();
    const columns = window.locator('.mod-root .workspace-leaf:visible .view-header-title');
    await expect(columns).toHaveText(['Pilzkunde_02_Stiel', '2. Vorlesung']);
    const strip = window.locator('.mod-root .mycel-trail-strip');
    await expect(strip).toHaveText(['Pilzkunde']);
    await strip.click();
    await expect(page).toContainText('Bis heute ist alles da.');

    // Ein Ordner ohne Termine ist eine einfache Liste.
    await treeRow(window, 'Rezepte').click();
    await expect(page.locator('.mycel-folder-row-name')).toHaveText(['Risotto']);
    await expect(page.locator('.mycel-lessons')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Klassisch klappt ein Klick den Ordner nur auf', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-folder-classic-'));
  try {
    await openVault(app, window, root, 'classic');
    await treeRow(window, 'Rezepte').click();
    await expect(treeRow(window, 'Rezepte/Risotto.md')).toBeVisible();
    await expect(window.locator('.mycel-folder-page')).toHaveCount(0);
    await treeRow(window, 'Rezepte').click();
    await expect(treeRow(window, 'Rezepte/Risotto.md')).toBeHidden();
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
