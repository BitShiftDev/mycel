import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const BASE = `# Leseliste
filters: file.inFolder("Bücher")
formulas:
  proSeite: (preis / seiten * 100).toFixed(1) + " ct"
properties:
  preis:
    displayName: Preis
  formula.proSeite:
    displayName: Je Seite
views:
  - type: table
    name: Alle Bücher
    order:
      - file.name
      - autor
      - preis
      - formula.proSeite
      - stand
      - file.tags
    summaries:
      preis: Sum
  - type: table
    name: Nach Stand
    order:
      - file.name
      - preis
    groupBy:
      property: stand
      direction: ASC
`;

function book(autor: string, preis: number, seiten: number, stand: string): string {
  return `---\nautor: "[[${autor}]]"\npreis: ${preis}\nseiten: ${seiten}\nstand: ${stand}\n---\n\n#buch\n`;
}

const FILES: Readonly<Record<string, string>> = {
  'Leseliste.base': BASE,
  'Bücher/Dune.md': book('Herbert', 14, 700, 'gelesen'),
  'Bücher/Emma.md': book('Austen', 9, 450, 'offen'),
  'Bücher/Faust.md': book('Goethe', 6, 200, 'offen'),
  'Übersicht.md': '# Übersicht\n\n![[Leseliste.base#Nach Stand]]\n',
};

test('Bases zeigt, sortiert und bettet ein', async ({ app, window, consoleErrors }, testInfo) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-bases-'));
  try {
    await mkdir(path.join(root, 'Bücher'), { recursive: true });
    for (const [file, text] of Object.entries(FILES)) await writeFile(path.join(root, file), text);

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    // Über den Dateibaum öffnen: Er zeigt, dass der Vault samt Dateien im Stamm gelesen ist.
    const tree = window.locator('.nav-files-container .tree-item-self');
    await expect(tree).toHaveCount(3);
    const open = (name: string) => tree.filter({ hasText: name }).click();

    await open('Leseliste');
    const view = window.locator('.workspace-leaf-content[data-type="bases"]');
    const names = view.locator('tbody td[data-property="file.name"]');
    await expect(names).toHaveText(['Dune', 'Emma', 'Faust']);
    await expect(view.locator('.bases-result-count')).toHaveText('3 Dateien');
    await expect(view.locator('tbody td[data-property="formula.proSeite"]').first()).toHaveText(
      '2.0 ct',
    );
    await expect(view.locator('tfoot')).toContainText('Summe29');
    await window.screenshot({ path: testInfo.outputPath('base-ansicht.png') });

    // Sortieren steht danach in der Datei, der Kommentar bleibt.
    await view.getByRole('button', { name: 'Preis', exact: true }).click();
    await expect(names).toHaveText(['Faust', 'Emma', 'Dune']);
    await expect
      .poll(() => readFile(path.join(root, 'Leseliste.base'), 'utf8'))
      .toContain('direction: ASC');
    expect(await readFile(path.join(root, 'Leseliste.base'), 'utf8')).toContain('# Leseliste');

    // Änderungen auf der Festplatte erscheinen.
    await writeFile(path.join(root, 'Bücher', 'Iwein.md'), book('Hartmann', 3, 150, 'offen'));
    await expect(names).toHaveText(['Iwein', 'Faust', 'Emma', 'Dune']);

    await view.getByRole('button', { name: 'Nach Stand' }).click();
    await expect(view.locator('.bases-group-name')).toHaveText(['stand: gelesen', 'stand: offen']);
    await window.screenshot({ path: testInfo.outputPath('base-gruppen.png') });

    await view.getByRole('button', { name: 'Quelltext' }).click();
    await expect(view.locator('textarea.bases-source')).toHaveValue(/# Leseliste/);
    await window.screenshot({ path: testInfo.outputPath('base-quelltext.png') });

    await open('Übersicht');
    await window.locator('.workspace-leaf-content[data-type="markdown"] .view-action').click();
    const embed = window.locator('.markdown-preview-view .bases-embed');
    await expect(embed.locator('tbody td[data-property="file.name"]')).toHaveCount(4);
    await window.screenshot({ path: testInfo.outputPath('base-eingebettet.png') });
    await embed.getByRole('link', { name: 'Emma' }).click();
    await expect(
      window.locator('.workspace-split.mod-root .workspace-tab-header.is-active'),
    ).toContainText('Emma');

    // Eine neue Base entsteht neben der aktiven Notiz.
    await window.locator('.side-dock-ribbon-action[aria-label="Neue Base anlegen"]').click();
    const created = path.join(root, 'Bücher', 'Unbenannt.base');
    await expect.poll(() => readFile(created, 'utf8').catch(() => '')).toContain('type: table');
    await expect(view.locator('.bases-result-count')).toHaveText(/Dateien$/);
    await window.screenshot({ path: testInfo.outputPath('base-neu.png') });

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
