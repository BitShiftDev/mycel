import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 9.2, Zeile 5: „Über Mycel“ nennt die Version aus dem Main-Prozess, „Fehler melden …“
 * zeigt den Bericht ohne Vault-Pfad und Notiznamen, legt ihn in die Zwischenablage und öffnet das
 * Formular im Browser. Zwischenablage und Browser sind ersetzt, damit der Test nichts von außen
 * berührt.
 */
test('Fehler melden: Bericht ohne private Angaben, Formular im Browser', async ({
  app,
  window,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-issue-'));
  try {
    await writeFile(path.join(root, 'Geheimes Tagebuch.md'), 'Liebes Tagebuch');
    const version = await app.evaluate(({ app: electronApp }) => electronApp.getVersion());
    await app.evaluate(({ dialog, shell }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
      const opened: string[] = [];
      (globalThis as { openedUrls?: string[] }).openedUrls = opened;
      shell.openExternal = (async (url: string) => {
        opened.push(url);
      }) as typeof shell.openExternal;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.nav-file-title', { hasText: 'Geheimes Tagebuch' })).toBeVisible();

    await window.evaluate((vaultRoot) => {
      const copied: string[] = [];
      (window as unknown as { copied: string[] }).copied = copied;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => void copied.push(text) },
      });
      console.error(`Speichern von ${vaultRoot}/Geheimes Tagebuch.md fehlgeschlagen`);
    }, root);

    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Über Mycel' }).click();
    await expect(settings.locator('.mycel-about-value').first()).toHaveText(version);
    await settings.getByRole('button', { name: 'Fehler melden …' }).click();

    const dialog = window.locator('.modal.mycel-issue-report');
    const report = dialog.getByLabel('Bericht');
    await expect(report).toHaveValue(new RegExp(`- Mycel ${version.replaceAll('.', '\\.')}`));
    const text = await report.inputValue();
    expect(text).toContain('Speichern von <Vault>/<Datei>.md fehlgeschlagen');
    expect(text).toMatch(/- Vault mit 1 Datei(,|\n)/);
    expect(text).not.toContain(root);
    expect(text).not.toContain('Tagebuch');

    await dialog.getByRole('button', { name: 'Kopieren und GitHub öffnen' }).click();
    await expect(dialog.getByRole('status')).toHaveText(/^Kopiert\./);
    expect(await window.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual(
      [text],
    );
    await expect
      .poll(() => app.evaluate(() => (globalThis as { openedUrls?: string[] }).openedUrls))
      .toEqual(['https://github.com/BitShiftDev/mycel/issues/new?template=bug.yml']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
