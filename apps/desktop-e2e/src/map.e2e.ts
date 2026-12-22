import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';
import { testPdf } from './test-pdf';

const MODULE = '1. Semester/Pilzkunde';

/** Karte und kleine Karte im Umfeld in der echten App, mit einem Skript, das nur der Termin verbindet. */
test('die Karte zeigt die Umgebung einer Notiz und lässt sich ablaufen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-map-'));
  try {
    const files = {
      '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
      [`${MODULE}/Skripte/Pilzkunde_01_Hut.pdf`]: testPdf(1),
      [`${MODULE}/Skripte/Pilzkunde_02_Stiel.pdf`]: testPdf(1),
      [`${MODULE}/Vorlesungen/1. Vorlesung.md`]: 'Der [[Hut]] und das [[Myzel]].\n',
      'Hut.md': 'Sitzt auf dem [[Stiel]].\n',
      'Myzel.md': 'Wächst im Boden.\n',
      'Stiel.md': 'Trägt den Hut.\n',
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
    await expect(window.locator('.mod-root .mycel-today')).toBeVisible();
    await window.keyboard.press('ControlOrMeta+o');
    await window.locator('.mycel-search-field .prompt-input').fill('1. vorlesung');
    await window.keyboard.press('Enter');
    await expect(window.locator('.mod-root .workspace-leaf.mod-active')).toContainText('Myzel');

    const map = window.locator('.mod-root .mycel-map');
    const node = (name: string) => map.locator('.mycel-map-name', { hasText: name });
    await window.keyboard.press('ControlOrMeta+g');
    await expect(map.locator('.mycel-map-node.mod-center')).toContainText('1. Vorlesung');
    await expect(map.locator('.mycel-map-node')).toHaveCount(4);
    await expect(node('Pilzkunde')).toContainText('pdf');
    await expect(window.locator('.mycel-nav-row.mod-map')).toHaveClass(/is-active/);

    await map.getByRole('button', { name: 'Einen Schritt weiter' }).click();
    await expect(node('Stiel')).toBeVisible();

    // Jeder Knoten liegt frei: Playwright klickt nur, was nichts verdeckt.
    await map.getByRole('button', { name: 'Hut, in die Mitte rücken', exact: true }).click();
    await expect(map.locator('h1')).toHaveText('Hut');
    await map.getByRole('button', { name: 'Zurück' }).click();
    await expect(map.locator('h1')).toHaveText('1. Vorlesung');
    await node('Myzel').click();
    await map.getByRole('button', { name: 'Öffnen', exact: true }).click();
    await expect(window.locator('.mod-root .workspace-leaf.mod-active')).toContainText(
      'Wächst im Boden.',
    );

    // Die kleine Karte folgt der offenen Notiz.
    await window.locator('.mycel-sidebar-toggle.mod-right').click();
    const mini = window.locator('.mycel-context my-mini-map');
    await expect(mini).toContainText('Verbunden mit');
    await mini.locator('.mycel-mini-map-node', { hasText: '1. Vorlesung' }).click();
    await expect(window.locator('.mod-root .workspace-leaf.mod-active')).toContainText('Der Hut');

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
