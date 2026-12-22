import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { testPdf } from './test-pdf';

const MODULE = '1. Semester/Pilzkunde';

/** Zieht Dateien von außen auf ein Element, wie aus der Dateiverwaltung. */
async function dropFiles(target: Locator, names: readonly string[]): Promise<void> {
  const transfer = await target.page().evaluateHandle((files) => {
    const data = new DataTransfer();
    for (const name of files) data.items.add(new File([`Inhalt von ${name}`], name));
    return data;
  }, names);
  await target.dispatchEvent('dragover', { dataTransfer: transfer });
  await target.dispatchEvent('drop', { dataTransfer: transfer });
}

/** Der Eingang in der echten App: hineinziehen, Vorschlag annehmen, Dateien auf der Festplatte. */
test('Dateien landen im Eingang und auf Klick an ihrem Platz', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-inbox-'));
  const onDisk = (file: string) =>
    access(path.join(root, file)).then(
      () => true,
      () => false,
    );
  try {
    const files = {
      '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
      [`${MODULE}/Skripte/Pilzkunde_01_Hut.pdf`]: testPdf(1),
      [`${MODULE}/Skripte/Pilzkunde_02_Stiel.pdf`]: testPdf(1),
      [`${MODULE}/Übungen/Blatt 1.pdf`]: testPdf(1),
      'Rezepte/Risotto.md': '# Risotto',
    };
    for (const [file, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), content);
    }
    await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    // Auf die Zeile links gezogen, öffnet sich der Eingang gleich.
    const row = window.locator('.mycel-nav-row.mod-inbox');
    await dropFiles(row, ['Pilzkunde_03_Sporen.pdf', 'Foto.jpg']);
    const inbox = window.locator('.mod-root .mycel-inbox');
    const items = inbox.locator('.mycel-inbox-item');
    await expect(items).toHaveCount(2);
    await expect(row.locator('.mycel-nav-row-count')).toHaveText('2');
    await expect(items.filter({ hasText: 'Foto.jpg' })).toContainText('Kein Vorschlag');
    await expect(items.filter({ hasText: 'Sporen' })).toContainText(
      'Nach Pilzkunde, Termin 3, Skript',
    );
    expect(await onDisk('Eingang/Pilzkunde_03_Sporen.pdf')).toBe(true);

    const filed = `${MODULE}/Skripte/Pilzkunde_03_Sporen.pdf`;
    await inbox.getByRole('button', { name: '„Pilzkunde_03_Sporen.pdf“ ablegen' }).click();
    await expect(items).toHaveCount(1);
    expect(await readFile(path.join(root, filed), 'utf8')).toBe(
      'Inhalt von Pilzkunde_03_Sporen.pdf',
    );
    expect(await onDisk('Eingang/Pilzkunde_03_Sporen.pdf')).toBe(false);
    await window.getByRole('button', { name: 'Rückgängig' }).last().click();
    await expect(items).toHaveCount(2);
    expect(await onDisk(filed)).toBe(false);

    // Auf die Seite gezogen; den Termin hält die Notiz „Termine“ fest.
    await dropFiles(inbox.locator('.mycel-inbox-drop'), ['Uebungsblatt_Stiel.pdf']);
    await expect(items).toHaveCount(3);
    await inbox.getByRole('button', { name: 'Alle 2 Vorschläge annehmen' }).click();
    await expect(items).toHaveCount(1);
    await expect
      .poll(() => readFile(path.join(root, MODULE, 'Termine.md'), 'utf8').catch(() => ''))
      .toContain('[[Uebungsblatt_Stiel.pdf]]');

    // Was keinen Vorschlag hat, bekommt seinen Ort von Hand.
    await inbox.getByRole('button', { name: 'Ort für „Foto.jpg“ wählen' }).click();
    await window.locator('.suggestion-item', { hasText: 'Rezepte' }).click();
    await expect(inbox).toContainText('Der Eingang ist leer.');
    expect(await onDisk('Rezepte/Foto.jpg')).toBe(true);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
