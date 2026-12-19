import type { ElectronApplication } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

/** Schließt das Hauptfenster wie ein Klick auf das Kreuz und wartet, bis die App beendet ist. */
async function closeWindow(app: ElectronApplication): Promise<void> {
  const exited = new Promise<void>((resolve) => app.process().once('exit', () => resolve()));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
  await exited;
}

/**
 * Bauplan 9.1, Punkt 8: Die App merkt sich den offenen Vault und sichert beim Schließen Layout und
 * Text, auch wenn die Wartezeiten des automatischen Speicherns noch nicht um sind.
 */
test('der letzte Vault öffnet beim Start, Schließen sichert Layout und Text', async () => {
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-restore-vault-'));
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-restore-profile-'));
  try {
    await writeFile(path.join(vault, 'Alpha.md'), 'Alpha');
    await writeFile(path.join(vault, 'Beta.md'), 'Beta');

    // Erster Start: Vault über den Dialog öffnen, zwei Notizen öffnen, in einer tippen.
    let app = await launchMycel(profile);
    let window = await app.firstWindow();
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vault);
    await expect(window.getByRole('button', { name: 'Vault öffnen …' })).toBeVisible();
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    await explorer.locator('[data-path="Alpha.md"]').click();
    await explorer.locator('[data-path="Beta.md"]').click({ modifiers: ['Control'] });
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
    await editor.click();
    await window.keyboard.press('Control+End');
    await window.keyboard.type(' getippt');
    // Sofort schließen: Weder der 2-s-Takt des Editors noch das Speichern des Layouts sind um.
    await closeWindow(app);

    expect(await readFile(path.join(vault, 'Beta.md'), 'utf8')).toBe('Beta getippt');

    // Zweiter Start mit demselben Profil: kein Klick nötig, Tabs sind wieder da.
    app = await launchMycel(profile);
    window = await app.firstWindow();
    const tabs = window.locator('.workspace-split.mod-root .workspace-tab-header');
    await expect(tabs).toHaveText(['Alpha', 'Beta']);
    await expect(window.locator('.mycel-empty-state')).toHaveCount(0);
    await expect(window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content')).toHaveText(
      'Beta getippt',
    );
    await closeWindow(app);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(profile, { recursive: true, force: true });
  }
});

/**
 * Bauplan 9.1, Punkt 8: Fehlt der Ordner des jüngsten Vaults, geht der nächste auf, statt am
 * fehlenden zu scheitern. Früher blieb die Startseite mit einem Banner „existiert nicht“.
 */
test('fehlt der Ordner des jüngsten Vaults, öffnet der nächste vorhandene', async () => {
  const gone = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-gone-vault-'));
  const there = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-there-vault-'));
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-gone-profile-'));
  try {
    await writeFile(path.join(there, 'Hier.md'), 'Hier');
    await rm(gone, { recursive: true, force: true });
    const day = 24 * 60 * 60 * 1000;
    await writeFile(
      path.join(profile, 'vaults.json'),
      JSON.stringify({
        version: 1,
        vaults: [
          { path: gone, name: path.basename(gone), openedAt: Date.now() - day },
          { path: there, name: path.basename(there), openedAt: Date.now() - 2 * day },
        ],
      }),
    );

    const app = await launchMycel(profile);
    const window = await app.firstWindow();
    await expect(window.locator('.mod-left-split [data-path="Hier.md"]')).toBeVisible();
    await expect(window.locator('.mycel-empty-state')).toHaveCount(0);
    await expect(window.getByRole('alert')).toHaveCount(0);
    await closeWindow(app);
  } finally {
    await rm(there, { recursive: true, force: true });
    await rm(profile, { recursive: true, force: true });
  }
});

test('fehlen alle Ordner, bleibt die Startseite, ohne Banner, und die Karte sagt warum', async () => {
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-gone-vault-'));
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-gone-profile-'));
  try {
    let app = await launchMycel(profile);
    let window = await app.firstWindow();
    await window.waitForLoadState('domcontentloaded');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vault);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.mod-left-split')).toBeVisible();
    await closeWindow(app);

    await rm(vault, { recursive: true, force: true });

    app = await launchMycel(profile);
    window = await app.firstWindow();
    const name = path.basename(vault);
    await expect(window.locator('.mycel-recent-name')).toHaveText([name]);
    // Die Karte nennt Befund und nächsten Schritt; ein Banner dazu wäre dieselbe Meldung doppelt.
    await expect(window.locator('.mycel-recent-problem')).toContainText('Ordner nicht gefunden');
    await expect(window.getByRole('alert')).toHaveCount(0);

    await window.getByRole('button', { name: `„${name}“ aus der Liste entfernen` }).click();
    await expect(window.locator('.mycel-recent')).toHaveCount(0);
    await closeWindow(app);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(profile, { recursive: true, force: true });
  }
});

/**
 * Bauplan 9.1, Punkt 8: Beenden von außen (Abmelden, `kill`) sichert wie das Schließen des
 * Fensters. Electron behandelt SIGTERM selbst als geordnetes Beenden; der Test hält fest, dass es
 * durch den Schließ-Wächter läuft und nicht sofort endet.
 */
test('SIGTERM sichert ungespeicherten Text vor dem Beenden', async () => {
  test.skip(process.platform === 'win32', 'Windows kennt kein SIGTERM für fremde Prozesse.');
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-sigterm-vault-'));
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-sigterm-profile-'));
  try {
    await writeFile(path.join(vault, 'Notiz.md'), 'Text');
    const app = await launchMycel(profile);
    const window = await app.firstWindow();
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vault);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
    await editor.click();
    await window.keyboard.press('Control+End');
    await window.keyboard.type(' getippt');

    const exited = new Promise<void>((resolve) => app.process().once('exit', () => resolve()));
    app.process().kill('SIGTERM');
    await exited;

    expect(await readFile(path.join(vault, 'Notiz.md'), 'utf8')).toBe('Text getippt');
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(profile, { recursive: true, force: true });
  }
});
