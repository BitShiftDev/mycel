import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const SAMPLE_PLUGIN = path.resolve(
  __dirname,
  '../../../libs/compat-obsidian/test-fixtures/sample-plugin',
);

/** Die Liste von oben nach unten, Überschriften mit `#`. */
const GROUPS = [
  '# Allgemein',
  'Darstellung',
  'Profil',
  'Tastenkürzel',
  '# Editor',
  'Formatierungsleiste',
  'Rechtschreibung',
  '# Dateien',
  'Dateibaum',
  'Anhänge',
  '# Notizen und Aufgaben',
  'Tägliche Notizen',
  'Vorlagen',
  'Notizen teilen und zusammenführen',
  'Aufgaben',
  '# Sync und Sicherung',
  'Synchronisierung',
  'Dateiwiederherstellung',
  '# Plugins',
  'Community-Plugins',
  'Mycel Sample',
  'Über Mycel',
];

/**
 * Die Tabs melden sich zu verschiedenen Zeiten an, manche erst mit nachgeladenem Code. Nur in der
 * ganzen App zeigt sich, ob jeder seine feste Stelle hat; ein neuer Tab ohne Eintrag in
 * `setting-sections.ts` fällt hier auf.
 */
test('Einstellungen stehen in festen Gruppen', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-settings-'));
  try {
    const pluginDir = path.join(root, '.obsidian', 'plugins', 'mycel-sample');
    await mkdir(path.dirname(pluginDir), { recursive: true });
    await cp(SAMPLE_PLUGIN, pluginDir, { recursive: true });
    await writeFile(path.join(root, '.obsidian', 'community-plugins.json'), '["mycel-sample"]');
    await writeFile(path.join(root, 'Start.md'), 'Willkommen');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window
      .locator('.modal.mycel-trust-prompt')
      .getByRole('button', { name: 'Vertrauen und aktivieren' })
      .click();
    await expect(window.locator('.status-bar')).toContainText('Beispiel aktiv');

    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    const list = () =>
      settings
        .locator('.vertical-tab-header-group-title, .vertical-tab-nav-item')
        .evaluateAll((els) =>
          els.map((el) =>
            el.classList.contains('vertical-tab-nav-item') ? el.textContent : `# ${el.textContent}`,
          ),
        );
    await expect.poll(list).toEqual(GROUPS);
    await expect(settings.locator('.vertical-tab-nav-item.is-active')).toHaveText('Darstellung');

    // Beim Suchen bleiben nur Tabs mit Treffern, unter ihren Überschriften.
    const search = settings.getByRole('searchbox');
    await search.fill('datumsformat');
    await expect.poll(list).toEqual(['# Notizen und Aufgaben', 'Tägliche Notizen', 'Vorlagen']);
    await search.fill('');
    await expect.poll(list).toEqual(GROUPS);

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
