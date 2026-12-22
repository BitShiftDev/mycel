import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/** Änderungen anderer Programme während des Tippens gehen nicht verloren (Git-Sync, Phase 1). */
test('Speichern führt fremde Änderungen zusammen und bewahrt widersprüchliche', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-conflicts-'));
  const file = path.join(root, 'Notiz.md');
  const read = () => readFile(file, 'utf8');
  const creationTime = () =>
    window.evaluate(async () => {
      const { app: plugins } = globalThis as unknown as {
        app: { vault: { adapter: { stat(path: string): Promise<{ ctime: number }> } } };
      };
      return (await plugins.vault.adapter.stat('Notiz.md')).ctime;
    });
  try {
    await writeFile(file, 'Oben\n\nUnten');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    await explorer.locator('[data-path="Notiz.md"]').click();
    const editor = window.locator('.mod-root .markdown-source-view .cm-content');

    const created = await creationTime();

    // Verschiedene Stellen: Beides landet in der Datei und im Editor.
    await editor.locator('.cm-line').last().click();
    await window.keyboard.press('End');
    await window.keyboard.type(' eigen');
    await writeFile(file, 'Oben fremd\n\nUnten');
    await expect.poll(read).toBe('Oben fremd\n\nUnten eigen');
    await expect(editor.locator('.cm-line')).toHaveText(['Oben fremd', '', 'Unten eigen']);
    await window.keyboard.type('!');
    await expect.poll(read).toBe('Oben fremd\n\nUnten eigen!');

    // Dieselbe Stelle: Die eigene Fassung bleibt, die andere liegt daneben.
    await window.keyboard.type(' Mehr');
    await writeFile(file, 'Oben fremd\n\nGanz anders');
    await expect.poll(read).toBe('Oben fremd\n\nUnten eigen! Mehr');
    const notice = window.locator('.notice', { hasText: 'auch außerhalb von Mycel geändert' });
    await expect(notice).toBeVisible();
    const copies = (await readdir(root)).filter((name) => name.startsWith('Notiz (Konflikt, '));
    expect(copies).toHaveLength(1);
    expect(await readFile(path.join(root, copies[0]!), 'utf8')).toBe('Oben fremd\n\nGanz anders');
    await expect(explorer.locator(`[data-path="${copies[0]}"]`)).toBeVisible();
    if (process.env['MYCEL_SHOT']) await window.screenshot({ path: process.env['MYCEL_SHOT'] });
    await notice.getByRole('button', { name: 'Vergleichen' }).click();
    const conflicts = window.locator('.mycel-conflicts');
    await expect(conflicts.locator('.mod-mine')).toHaveText('Unten eigen! Mehr');
    await expect(conflicts.locator('.mod-theirs pre')).toHaveText('Ganz anders');

    // Das Austauschen der Datei hinterlässt nichts und ändert „Erstellt“ nicht.
    expect((await readdir(root)).filter((name) => name.endsWith('.tmp'))).toEqual([]);
    expect(await creationTime()).toBe(created);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
