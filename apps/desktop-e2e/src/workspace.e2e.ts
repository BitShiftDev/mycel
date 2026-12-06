import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 5, P1: Vault über die Oberfläche öffnen, Dateibaum in der linken Seitenleiste, Notiz im
 * Tab öffnen, Änderungen auf der Festplatte sehen und das Layout in `.mycel/` speichern.
 */
test('Dateibaum öffnet Notizen in Tabs und folgt der Festplatte', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-workspace-'));
  try {
    await mkdir(path.join(root, 'Projekte'));
    await writeFile(path.join(root, 'Projekte', 'Plan.md'), '# Plan\n\nErster Schritt');
    await writeFile(path.join(root, 'Start.md'), 'Willkommen');

    // Statt des Ordnerdialogs liefert der Main-Prozess den Test-Vault.
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    await expect(explorer.locator('.tree-item-self')).toHaveText(['Projekte', 'Start']);

    await explorer.getByRole('treeitem', { name: 'Projekte' }).click();
    await explorer.locator('[data-path="Projekte/Plan.md"]').click();

    // Das Kontextmenü bringt auch die Einträge interner Plugins mit (Bauplan 6.2, Stufe 3).
    await explorer.getByRole('treeitem', { name: 'Projekte' }).click({ button: 'right' });
    await expect(window.locator('.menu .menu-item-title')).toHaveText([
      'Neue Notiz',
      'Neuer Ordner',
      'Alle Ordner zuklappen',
      'Umbenennen',
      'Verschieben nach …',
      'Pfad kopieren',
      'Im Ordner suchen',
      'Im Dateimanager zeigen',
      'Lesezeichen setzen',
      'In den Papierkorb',
    ]);
    await window.keyboard.press('Escape');

    const main = window.locator('.workspace-split.mod-root');
    const editor = main.locator('.workspace-leaf:not([hidden]) .markdown-source-view .cm-content');
    await expect(editor.locator('.cm-line')).toHaveText(['# Plan', '', 'Erster Schritt']);
    await expect(main.locator('.workspace-tab-header.is-active')).toContainText('Plan');

    await writeFile(path.join(root, 'Projekte', 'Plan.md'), '# Plan\n\nZweiter Schritt');
    await expect(editor).toContainText('Zweiter Schritt');

    // Eingaben landen kurz danach in der Datei (Bauplan 1, Grundsatz 1).
    await editor.locator('.cm-line').last().click();
    await window.keyboard.press('End');
    await window.keyboard.type(' und ==mehr==');
    await expect
      .poll(() => readFile(path.join(root, 'Projekte', 'Plan.md'), 'utf8'))
      .toBe('# Plan\n\nZweiter Schritt und ==mehr==');
    // Außerhalb der Zeile blendet die Live Preview das Markdown der Überschrift aus.
    await expect(editor.locator('.cm-line').first()).toHaveText('Plan');

    await writeFile(path.join(root, 'Neu.md'), '');
    await expect(explorer.locator('[data-path="Neu.md"]')).toBeVisible();

    await expect
      .poll(async () =>
        readFile(path.join(root, '.mycel', 'workspace.json'), 'utf8').catch(() => ''),
      )
      .toContain('Projekte/Plan.md');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
