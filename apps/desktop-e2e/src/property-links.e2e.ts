import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const NOTE = [
  '---',
  'modul: "[[Betriebliche Informationssysteme]]"',
  'semester: "[[3. Semester|Drittes Semester]]"',
  'verwandt:',
  '  - "[[Betriebliche Informationssysteme]]"',
  '---',
  'Text der Notiz.',
].join('\n');

/**
 * Bauplan 5, P4: Wiki-Links in Eigenschaften erscheinen in Leseansicht und Live Preview ohne
 * Klammern und öffnen per Klick; mit dem Fokus im Feld steht der Quelltext da.
 */
test('Links in Eigenschaften zeigen keine Klammern und öffnen die Notiz', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-property-links-'));
  try {
    await writeFile(path.join(root, 'Notiz.md'), NOTE);
    await writeFile(path.join(root, 'Betriebliche Informationssysteme.md'), '# Modul\n');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split .nav-files-container [data-path="Notiz.md"]').click();

    const leaf = window.locator('.workspace-split.mod-root .workspace-leaf:not([hidden])');

    // Live Preview: Anzeige über dem Feld, Quelltext erst mit Fokus.
    const source = leaf.locator('.markdown-source-view .metadata-container');
    const modul = source.locator('.metadata-property[data-property-key="modul"]');
    await expect(modul.locator('.metadata-link-display')).toHaveText(
      'Betriebliche Informationssysteme',
    );
    await expect(
      source.locator('.metadata-property[data-property-key="semester"] .metadata-link-display'),
    ).toHaveText('Drittes Semester');
    await expect(
      source.locator('.metadata-property[data-property-key="semester"] a.is-unresolved'),
    ).toHaveCount(1);
    await expect(
      source.locator('.metadata-property[data-property-key="verwandt"] .multi-select-pill'),
    ).toHaveText(['Betriebliche Informationssysteme']);
    // Name und Wert stehen auf einer Linie (vorher saß der Wert 2 px höher).
    const middle = async (selector: string) => {
      const box = await modul.locator(selector).boundingBox();
      return box ? box.y + box.height / 2 : NaN;
    };
    expect(
      Math.abs((await middle('.metadata-property-key-input')) - (await middle('.metadata-input'))),
    ).toBeLessThan(0.5);
    await modul.locator('.metadata-link-display').click({ position: { x: 400, y: 10 } });
    const input = modul.locator('input.metadata-input');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('[[Betriebliche Informationssysteme]]');
    await expect(modul.locator('.metadata-link-display')).toBeHidden();

    // Leseansicht: dieselbe Darstellung, ein Klick öffnet die Notiz im selben Tab.
    await window.getByRole('button', { name: 'Leseansicht (Strg+E)' }).click();
    const reading = leaf.locator('.markdown-reading-view .metadata-container');
    const link = reading.locator(
      '.metadata-property[data-property-key="modul"] .metadata-link-display a.internal-link',
    );
    await expect(link).toHaveText('Betriebliche Informationssysteme');
    await window.screenshot({ path: test.info().outputPath('leseansicht.png') });
    await link.click();
    await expect(leaf.locator('.view-header-title')).toHaveText('Betriebliche Informationssysteme');

    // Seitenleiste „Eigenschaften der Notiz“: Der Link öffnet im Inhalts-Tab, nicht in der Leiste.
    await window.locator('.mod-left-split .nav-files-container [data-path="Notiz.md"]').click();
    await expect(leaf.locator('.view-header-title')).toHaveText('Notiz');
    await window.keyboard.press('Control+P');
    await window.keyboard.type('Eigenschaften der Notiz anzeigen');
    await window.keyboard.press('Enter');
    const sidebar = window.locator('.workspace-split.mod-right-split .file-properties-view');
    const sideLink = sidebar.locator(
      '.metadata-property[data-property-key="modul"] a.internal-link',
    );
    await expect(sideLink).toHaveText('Betriebliche Informationssysteme');
    await expect(
      sidebar.locator('.metadata-property[data-property-key="semester"] a.is-unresolved'),
    ).toHaveCount(1);
    await sideLink.click();
    await expect(leaf.locator('.view-header-title')).toHaveText('Betriebliche Informationssysteme');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
