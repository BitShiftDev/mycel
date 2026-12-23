import type { ElectronApplication, Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

/** Ein englisches System, und keine Vorgabe über `MYCEL_LANGUAGE`: Es gilt die Wahl im Profil. */
const ENGLISH_SYSTEM = { MYCEL_LANGUAGE: '', LANGUAGE: 'en_US', LANG: 'en_US.UTF-8' };

let profile: string;
let root: string;

test.beforeEach(async () => {
  profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-language-profile-'));
  root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-language-'));
  await writeFile(path.join(root, 'Start.md'), '# Start');
});

test.afterEach(async () => {
  await Promise.all([profile, root].map((dir) => rm(dir, { recursive: true, force: true })));
});

async function openVault(app: ElectronApplication, window: Page, button: string): Promise<void> {
  await app.evaluate(({ dialog }, vaultRoot) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [vaultRoot] })) as never;
  }, root);
  await window.getByRole('button', { name: button }).click();
  await expect(window.locator('.mod-left-split [data-path="Start.md"]')).toBeVisible();
}

test('neue Installationen folgen dem System, auch nach dem ersten Vault', async () => {
  let app = await launchMycel(profile, ENGLISH_SYSTEM);
  try {
    await openVault(app, await app.firstWindow(), 'Open vault …');
  } finally {
    await app.close();
  }
  app = await launchMycel(profile, ENGLISH_SYSTEM);
  try {
    const window = await app.firstWindow();
    await expect(window.locator('.mod-left-split [data-path="Start.md"]')).toBeVisible();
    await expect(window.locator('html')).toHaveAttribute('lang', 'en');
  } finally {
    await app.close();
  }
});

test('wer Mycel schon nutzt, bleibt bei Deutsch und kann auf Englisch umstellen', async () => {
  await writeFile(path.join(profile, 'vaults.json'), '{"version":1,"vaults":[]}');
  const restarted = path.join(profile, 'restarted');

  const app = await launchMycel(profile, ENGLISH_SYSTEM);
  let closed = false;
  try {
    const window = await app.firstWindow();
    await openVault(app, window, 'Vault öffnen …');

    // Ein echter Neustart liefe außerhalb von Playwright weiter; hier zählt, dass er bestellt wird.
    await app.evaluate(({ app: electronApp }, marker) => {
      electronApp.relaunch = () =>
        process.getBuiltinModule('node:fs').writeFileSync(marker, 'relaunch');
    }, restarted);

    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Darstellung' }).click();
    const row = settings.locator('.mycel-language-setting');
    const restart = row.getByRole('button', { name: 'Jetzt neu starten' });
    await expect(row.getByRole('combobox')).toHaveValue('de');
    await expect(restart).toBeHidden();

    await row.getByRole('combobox').selectOption({ label: 'English' });
    await expect(row).toContainText('Mycel startet beim nächsten Mal auf English.');
    // Bis zum Neustart bleibt alles, wie es ist.
    await expect(window.locator('html')).toHaveAttribute('lang', 'de');
    const exit = app.waitForEvent('close');
    await restart.click();
    await exit;
    closed = true;
  } finally {
    if (!closed) await app.close();
  }
  expect(existsSync(restarted)).toBe(true);
  expect(JSON.parse(await readFile(path.join(profile, 'language.json'), 'utf8'))).toMatchObject({
    language: 'en',
  });

  const next = await launchMycel(profile, ENGLISH_SYSTEM);
  try {
    const window = await next.firstWindow();
    await expect(window.locator('.mod-left-split [data-path="Start.md"]')).toBeVisible();
    await expect(window.locator('html')).toHaveAttribute('lang', 'en');
  } finally {
    await next.close();
  }
});
