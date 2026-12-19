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

const LONG =
  'Karte kann vorgegeben sein, dann einzeichnen (Vektor gegeben; Zahlen erkäntlich einzeichnen) ' +
  'und danach noch einen sehr langen Satz anhängen, damit die Zeile im Editor sicher umbricht.';

const NESTED = `- Pledge Algorithmus
\t- Folie 18 Pseudocode und PAP
\t- ${LONG}
\t\t- Tiefer
1. Nummer
   ${LONG}

Ende
`;

/**
 * Verschachtelte Listen rücken nach der Ebene ein (nicht nach dem Leerraum im Quelltext), und
 * umbrochene Zeilen beginnen unter dem Text des Eintrags statt am linken Rand.
 */
test('Listen haben einen hängenden Einzug nach Verschachtelungstiefe', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-list-indent-'));
  try {
    await writeFile(path.join(root, 'Einzug.md'), NESTED);
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Einzug.md"]').click();
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
    await expect(editor.locator('.list-bullet')).not.toHaveCount(0);

    /** Linke Kanten der Textzeilen (erste und umbrochene) einer Editorzeile, in Bildschirmpixeln. */
    const edges = (index: number) =>
      editor.locator('.cm-line').nth(index).evaluate((line) => {
        const lefts: number[] = [];
        const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of Array.from(range.getClientRects())) {
            if (rect.width > 0) lefts.push(Math.round(rect.left));
          }
        }
        return lefts;
      });

    const top = await edges(0);
    const nested = await edges(1);
    const wrapped = await edges(2);
    // Tiefere Ebene steht deutlich weiter rechts (mehr als ein Zeichen), nicht nur um einen Tab.
    expect(nested[0]! - top[top.length - 1]!).toBeGreaterThan(8);
    // Der Text umgebrochener Zeilen beginnt dort, wo die erste Zeile ihren Text beginnt.
    expect(wrapped.length).toBeGreaterThan(1);
    expect(new Set(wrapped).size).toBe(1);
    expect(wrapped[0]).toBe(nested[0]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
