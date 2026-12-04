import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const NOTE = [
  '---',
  'titel: Eigenschaften zählen nicht',
  '---',
  '# Titel',
  '',
  'Ein Satz mit Fußnote[^1].',
  '',
  '## Abschnitt A',
  '',
  '### Unterpunkt',
  '',
  '## Abschnitt B',
  '',
  '[^1]: Die Anmerkung.',
].join('\n');

/**
 * Bauplan 5, P4: Gliederung, Fußnoten und Wortzähler folgen dem Text im Editor; Lesezeichen
 * lassen sich setzen, entfernen und mit Rückgängig zurückholen.
 */
test('Gliederung, Fußnoten, Wortzähler und Lesezeichen folgen der aktiven Notiz', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-panes-'));
  try {
    await writeFile(path.join(root, 'Notiz.md'), NOTE);

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split .nav-files-container [data-path="Notiz.md"]').click();

    const wordCount = window.locator('.status-bar .plugin-word-count');
    await expect(wordCount).toHaveText('14 Wörter · 104 Zeichen');

    const runCommand = async (name: string) => {
      await window.keyboard.press('Control+P');
      await window.keyboard.type(name);
      await window.keyboard.press('Enter');
    };

    await runCommand('Gliederung anzeigen');
    const right = window.locator('.workspace-split.mod-right-split');
    const outline = right.locator('.outline');
    await expect(outline.locator('.tree-item-inner')).toHaveText([
      'Titel',
      'Abschnitt A',
      'Unterpunkt',
      'Abschnitt B',
    ]);

    // Neue Überschrift erscheint ohne Speichern.
    const main = window.locator('.workspace-split.mod-root');
    await main.locator('.workspace-leaf:not([hidden]) .cm-content').click();
    await window.keyboard.press('Control+End');
    await window.keyboard.type('\n\n## Neu');
    await expect(outline.locator('.tree-item-inner')).toHaveText([
      'Titel',
      'Abschnitt A',
      'Unterpunkt',
      'Abschnitt B',
      'Neu',
    ]);
    await expect(wordCount).toHaveText(/^15 Wörter · /);

    await outline.locator('.tree-item-inner', { hasText: 'Abschnitt A' }).click();
    await expect(outline.locator('.tree-item-self.is-active')).toHaveText('Abschnitt A');

    await right.locator('.workspace-tab-header', { hasText: 'Fußnoten' }).click();
    const footnotes = right.locator('.footnotes');
    await expect(footnotes.locator('.footnote-number')).toHaveText(['1']);
    await expect(footnotes.locator('.footnote-text')).toHaveText(['Die Anmerkung.']);

    // Lesezeichen: setzen per Befehl, entfernen per Entf, zurückholen per Rückgängig.
    await runCommand('Lesezeichen für die aktive Datei');
    const left = window.locator('.workspace-split.mod-left-split');
    await left.locator('.workspace-tab-header', { hasText: 'Lesezeichen' }).click();
    const bookmarks = left.locator('.bookmarks');
    const entry = bookmarks.locator('.tree-item-inner', { hasText: 'Notiz' });
    await expect(entry).toBeVisible();
    await expect
      .poll(async () => readFile(path.join(root, '.mycel/bookmarks.json'), 'utf8').catch(() => ''))
      .toContain('"path": "Notiz.md"');

    await entry.focus();
    await window.keyboard.press('Delete');
    await expect(bookmarks.locator('.tree-item-inner')).toHaveCount(0);
    await window.locator('.notice .notice-action', { hasText: 'Rückgängig' }).last().click();
    await expect(entry).toBeVisible();

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
