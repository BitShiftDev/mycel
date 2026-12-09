import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const NOTE = `# Liste

- [ ] offen
- [x] erledigt
- Punkt

> [!tip] Hinweis
> Inhalt mit [[Liste]]
`;

/**
 * Bauplan 9.1, Beobachtungen beim Aufnehmen der Screenshots: Callouts standen in der Live Preview
 * als Quelltext, vor Aufgaben blieb der Listenstrich sichtbar.
 */
test('Callouts, Aufgaben und Aufzählungen erscheinen in der Live Preview gerendert', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-live-preview-'));
  try {
    await writeFile(path.join(root, 'Liste.md'), NOTE);
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Liste.md"]').click();
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');

    // Der Cursor steht nach dem Öffnen am Anfang, also nur in der Überschrift.
    const callout = editor.locator('.cm-callout .callout[data-callout="tip"]');
    await expect(callout.locator('.callout-title-inner')).toHaveText('Hinweis');
    await expect(callout.locator('.callout-icon svg')).toHaveCount(1);
    await expect(callout.locator('a.internal-link')).toHaveText('Liste');
    await expect(editor.locator('.task-list-item-checkbox')).toHaveCount(2);
    await expect(editor.locator('.list-bullet')).toHaveCount(1);
    const lines = editor.locator('.cm-line');
    await expect(lines.nth(2)).toHaveText('offen');
    await expect(lines.nth(3)).toHaveText('erledigt');

    // Ein Klick in das Callout zeigt seinen Quelltext zum Bearbeiten.
    await callout.locator('.callout-content p').click({ position: { x: 4, y: 4 } });
    await expect(editor.locator('.cm-callout')).toHaveCount(0);
    await expect(editor).toContainText('> [!tip] Hinweis');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
