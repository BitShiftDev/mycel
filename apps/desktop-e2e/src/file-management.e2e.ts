import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 9.1, Punkt 6: Dateien im Dateibaum umbenennen, verschieben und löschen. Links in anderen
 * Notizen ziehen mit, und jeder Schritt lässt sich über den Hinweis zurücknehmen.
 */
test('Dateien umbenennen, verschieben und löschen, mit Links und Rückgängig', async ({
  app,
  window,
}) => {
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-files-vault-'));
  const trashDir = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-files-trash-'));
  try {
    await writeFile(path.join(vault, 'Alt.md'), 'Inhalt');
    await writeFile(path.join(vault, 'Ref.md'), 'Siehe [[Alt]].');
    await mkdir(path.join(vault, 'Ordner'));
    await writeFile(path.join(vault, 'Ordner', 'Leer.md'), '');

    await app.evaluate(
      ({ dialog, shell }, { vaultRoot, trash }) => {
        dialog.showOpenDialog = (async () => ({
          canceled: false,
          filePaths: [vaultRoot],
        })) as unknown as typeof dialog.showOpenDialog;
        // Der Test-Vault liegt oft auf einem Dateisystem ohne Papierkorb des Systems.
        const { renameSync } = process.mainModule!.require('node:fs') as typeof import('node:fs');
        const { basename, join } = process.mainModule!.require(
          'node:path',
        ) as typeof import('node:path');
        shell.trashItem = async (target: string) =>
          renameSync(target, join(trash, basename(target)));
      },
      { vaultRoot: vault, trash: trashDir },
    );

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    const row = (relative: string) => explorer.locator(`[data-path="${relative}"]`);
    const read = (relative: string) => readFile(path.join(vault, relative), 'utf8');
    const undo = () =>
      window.locator('.notice-container .notice-action', { hasText: 'Rückgängig' }).last().click();

    // Umbenennen mit F2: Der Link in Ref.md zieht mit.
    await row('Alt.md').click();
    await row('Alt.md').press('F2');
    const input = explorer.locator('.nav-rename-input');
    await expect(input).toBeFocused();
    await input.fill('Neu');
    await input.press('Enter');
    await expect(row('Neu.md')).toBeVisible();
    await expect.poll(() => read('Ref.md')).toBe('Siehe [[Neu]].');
    expect(existsSync(path.join(vault, 'Alt.md'))).toBe(false);

    // Rückgängig bringt Datei und Link zurück.
    await undo();
    await expect(row('Alt.md')).toBeVisible();
    await expect.poll(() => read('Ref.md')).toBe('Siehe [[Alt]].');

    // Ein ungültiger Name bleibt im Feld stehen und sagt, warum.
    await row('Alt.md').focus();
    await row('Alt.md').press('F2');
    await input.fill('Ref');
    await expect(explorer.locator('.nav-rename-error')).toContainText('schon eine Datei');
    await input.press('Escape');
    await expect(input).toHaveCount(0);

    // Verschieben durch Ziehen auf den Ordner; `[[Alt]]` bleibt gültig und unverändert.
    await row('Alt.md').dragTo(row('Ordner'));
    await expect.poll(() => existsSync(path.join(vault, 'Ordner', 'Alt.md'))).toBe(true);
    expect(await read('Ref.md')).toBe('Siehe [[Alt]].');

    // Löschen mit Entf, dann Rückgängig.
    if (!(await row('Ordner/Alt.md').isVisible())) await row('Ordner').click();
    await row('Ordner/Alt.md').focus();
    await row('Ordner/Alt.md').press('Delete');
    await expect.poll(() => existsSync(path.join(vault, 'Ordner', 'Alt.md'))).toBe(false);
    await expect(row('Ordner/Alt.md')).toHaveCount(0);
    await undo();
    await expect.poll(() => existsSync(path.join(vault, 'Ordner', 'Alt.md'))).toBe(true);
    expect(await read('Ordner/Alt.md')).toBe('Inhalt');
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(trashDir, { recursive: true, force: true });
  }
});

/**
 * Bauplan 9.1, Punkt 6, Rest: „Im Dateimanager zeigen“ geht über den Main-Prozess, und ein
 * Umbenennen nur der Schreibweise gilt nicht als vergebener Name.
 */
test('Im Dateimanager zeigen und Umbenennen nur der Schreibweise', async ({ app, window }) => {
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-files-reveal-'));
  try {
    await writeFile(path.join(vault, 'notiz.md'), 'Inhalt');
    await writeFile(path.join(vault, 'Ref.md'), 'Siehe [[notiz]].');

    await app.evaluate(({ dialog, shell }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
      // Der Test öffnet keinen Dateimanager, sondern merkt sich, was gezeigt werden sollte.
      const shown: string[] = [];
      (globalThis as { __revealed?: string[] }).__revealed = shown;
      shell.showItemInFolder = (target: string) => void shown.push(target);
    }, vault);

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    const row = (relative: string) => explorer.locator(`[data-path="${relative}"]`);

    await row('notiz.md').click({ button: 'right' });
    await window.locator('.menu-item', { hasText: 'Im Dateimanager zeigen' }).click();
    await expect
      .poll(() =>
        app.evaluate(() => (globalThis as { __revealed?: string[] }).__revealed?.slice() ?? []),
      )
      .toEqual([path.join(vault, 'notiz.md')]);

    await row('notiz.md').press('F2');
    const input = explorer.locator('.nav-rename-input');
    await input.fill('Notiz');
    await expect(explorer.locator('.nav-rename-error')).toBeHidden();
    await input.press('Enter');
    await expect(row('Notiz.md')).toBeVisible();
    await expect(row('notiz.md')).toHaveCount(0);
    expect(await readFile(path.join(vault, 'Ref.md'), 'utf8')).toBe('Siehe [[notiz]].');
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

/**
 * Leitlinie „Rückmeldung“: Lehnt der Papierkorb des Systems ab (Netzlaufwerk, Linux ohne
 * Papierkorb), steht in der Meldung ein deutscher Satz mit dem nächsten Schritt, nicht die
 * Electron-Zeile „Error invoking remote method …“. Die Datei bleibt, wo sie ist.
 */
test('Papierkorb nimmt nicht an: Fehler in Klartext, Datei bleibt', async ({
  app,
  window,
  consoleErrors,
}) => {
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-files-trash-'));
  try {
    await writeFile(path.join(vault, 'Bleibt.md'), 'Inhalt');
    await app.evaluate(({ dialog, shell }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
      shell.trashItem = async () => {
        throw new Error('Failed to move item to trash');
      };
    }, vault);

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    const row = explorer.locator('[data-path="Bleibt.md"]');
    await row.click();
    await row.press('Delete');

    const notice = window.locator('.notice-container .notice');
    await expect(notice).toContainText('Löschen ist gescheitert');
    await expect(notice).toContainText('Papierkorb des Systems');
    await expect(notice).toContainText('bleibt unverändert');
    await expect(notice).not.toContainText('Error invoking');
    await expect(row).toBeVisible();
    expect(await readFile(path.join(vault, 'Bleibt.md'), 'utf8')).toBe('Inhalt');
    // Der Stacktrace bleibt in der Konsole; das ist hier gewollt und kein Fehler der App.
    expect(consoleErrors.filter((line) => !/Löschen ist gescheitert/.test(line))).toEqual([]);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});
