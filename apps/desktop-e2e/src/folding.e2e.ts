import type { ElectronApplication, Page } from '@playwright/test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

const NOTE = [
  '# Garten',
  'Einleitung',
  '## Beete',
  '- Gemüse',
  '  - Tomaten',
  '  - Bohnen',
  '- Kräuter',
  '## Wege',
  'Kies',
  '# Ende',
  'Schluss',
].join('\n');

async function closeWindow(app: ElectronApplication): Promise<void> {
  const exited = new Promise<void>((resolve) => app.process().once('exit', () => resolve()));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
  await exited;
}

function editorOf(window: Page) {
  return window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
}

/** Die Zeile mit diesem Text (Live Preview blendet `#` aus, der Text bleibt). */
function lineOf(window: Page, text: string) {
  return editorOf(window).locator('.cm-line', { hasText: text }).first();
}

async function runCommand(window: Page, name: string): Promise<void> {
  await window.keyboard.press('Control+P');
  await window.locator('.prompt-input').fill(name);
  await window.keyboard.press('Enter');
}

/**
 * Bauplan 6.2, Stufe 3 (`app.foldManager`): Falten im Editor. Geprüft wird, was jsdom nicht kann:
 * Lage und Größe des Pfeils im Rand, Sichtbarkeit beim Überfahren, der Platzhalter und dass die
 * Faltung einen Neustart übersteht.
 */
test('Abschnitte per Pfeil und Befehl falten, Faltung bleibt über einen Neustart', async () => {
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-fold-vault-'));
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-fold-profile-'));
  try {
    await writeFile(path.join(vault, 'Garten.md'), NOTE);
    let app = await launchMycel(profile);
    let window = await app.firstWindow();
    const errors: string[] = [];
    window.on('pageerror', (error) => errors.push(error.message));
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vault);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Garten.md"]').click();
    await expect(lineOf(window, 'Kies')).toBeVisible();

    // Der Pfeil hängt links vor der Überschrift, ist unsichtbar und erscheint beim Überfahren.
    const beete = lineOf(window, 'Beete');
    const indicator = beete.locator('.collapse-indicator');
    await expect(indicator).toHaveCSS('opacity', '0');
    await beete.hover();
    await expect(indicator).toHaveCSS('opacity', '1');
    const box = await indicator.boundingBox();
    const text = await beete.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(20);
    expect(box && text ? box.x + box.width : 0).toBeLessThanOrEqual((text?.x ?? 0) + 8);

    // Zuklappen: Unterpunkte und Abschnitt verschwinden, der Platzhalter nennt die Zeilen.
    await indicator.click();
    await expect(lineOf(window, 'Tomaten')).toHaveCount(0);
    await expect(lineOf(window, 'Wege')).toBeVisible();
    await expect(beete.locator('.mycel-fold-placeholder')).toHaveText('… 4 Zeilen');
    await window.mouse.move(0, 0);
    await expect(indicator).toHaveCSS('opacity', '1');
    await window.screenshot({ path: 'test-results/folding-hell.png' });

    // Listenpunkte haben einen eigenen Pfeil.
    await indicator.click();
    const gemuese = lineOf(window, 'Gemüse');
    await gemuese.hover();
    await gemuese.locator('.collapse-indicator').click();
    await expect(lineOf(window, 'Tomaten')).toHaveCount(0);
    await expect(lineOf(window, 'Kräuter')).toBeVisible();
    await expect(gemuese.locator('.mycel-fold-placeholder')).toHaveText('… 2 Zeilen');

    // Neustart: Die Notiz öffnet wieder, der Listenpunkt ist noch zu.
    await closeWindow(app);
    app = await launchMycel(profile);
    window = await app.firstWindow();
    window.on('pageerror', (error) => errors.push(error.message));
    await expect(lineOf(window, 'Kräuter')).toBeVisible();
    await expect(lineOf(window, 'Tomaten')).toHaveCount(0);

    // Befehle: alles zu, dann alles auf; ein Klick auf den Platzhalter klappt auf.
    await editorOf(window).click();
    await runCommand(window, 'Alle Abschnitte zuklappen');
    await expect(lineOf(window, 'Einleitung')).toHaveCount(0);
    await expect(lineOf(window, 'Schluss')).toHaveCount(0);
    await runCommand(window, 'Dunkles Farbschema verwenden');
    await window.screenshot({ path: 'test-results/folding-dunkel.png' });
    await lineOf(window, 'Ende').locator('.mycel-fold-placeholder').click();
    await expect(lineOf(window, 'Schluss')).toBeVisible();
    await runCommand(window, 'Alle Abschnitte aufklappen');
    await expect(lineOf(window, 'Tomaten')).toBeVisible();
    expect(errors).toEqual([]);
    await closeWindow(app);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(profile, { recursive: true, force: true });
  }
});
