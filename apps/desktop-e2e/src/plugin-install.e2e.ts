import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const MAIN = `
const { Plugin } = require('obsidian');
module.exports = class extends Plugin {
  onload() {
    this.addStatusBarItem().addClass('mycel-installed-probe');
  }
};
`;

const MANIFEST = JSON.stringify({
  id: 'installed-probe',
  name: 'Installierte Probe',
  version: '1.2.0',
  minAppVersion: '1.0.0',
  author: 'Mycel',
  description: 'Plugin aus einem nachgebauten Release.',
});

const DOWNLOAD = 'https://github.com/mycel/probe/releases/download/1.2.0';

/** Antworten von GitHub je Adresse, ohne Netz (Bauplan 9.2, Zeile 4: der Download ist ersetzt). */
const ROUTES: Record<string, { status: number; body: string }> = {
  'https://api.github.com/repos/mycel/probe/releases/latest': {
    status: 200,
    body: JSON.stringify({
      tag_name: '1.2.0',
      html_url: 'https://github.com/mycel/probe/releases/tag/1.2.0',
      assets: ['manifest.json', 'main.js'].map((name) => ({
        name,
        browser_download_url: `${DOWNLOAD}/${name}`,
        size: 100,
      })),
    }),
  },
  [`${DOWNLOAD}/manifest.json`]: { status: 200, body: MANIFEST },
  [`${DOWNLOAD}/main.js`]: { status: 200, body: MAIN },
  'https://api.github.com/repos/mycel/fehlt/releases/latest': { status: 404, body: '{}' },
  'https://api.github.com/repos/mycel/fehlt': { status: 404, body: '{}' },
};

test('Ein Plugin aus einem Release installieren, aktivieren und deinstallieren', async ({
  app,
  window,
}) => {
  test.setTimeout(60_000);
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-install-vault-'));
  const trash = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-install-trash-'));
  try {
    await app.evaluate(
      ({ dialog, net, shell }, { vaultRoot, trashDir, routes }) => {
        dialog.showOpenDialog = (async () => ({
          canceled: false,
          filePaths: [vaultRoot],
        })) as unknown as typeof dialog.showOpenDialog;
        const { renameSync } = process.mainModule!.require('node:fs') as typeof import('node:fs');
        const { basename, join } = process.mainModule!.require(
          'node:path',
        ) as typeof import('node:path');
        shell.trashItem = async (target: string) =>
          renameSync(target, join(trashDir, basename(target)));
        const requested: string[] = [];
        (globalThis as { __requested?: string[] }).__requested = requested;
        net.fetch = (async (url: string) => {
          requested.push(url);
          const route = routes[url];
          if (!route) throw new TypeError(`net::ERR_NAME_NOT_RESOLVED ${url}`);
          return new Response(route.body, { status: route.status });
        }) as typeof net.fetch;
      },
      { vaultRoot: vault, trashDir: trash, routes: ROUTES },
    );

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.mod-left-split .nav-files-container')).toBeVisible();
    // Der Tab „Community-Plugins“ kommt mit der Kompatibilitätsschicht, die nachlädt.
    await window.waitForFunction(() => 'mycelDiagnostics' in window);
    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Community-Plugins' }).click();
    const install = settings.locator('.mycel-plugin-install');
    const field = install.getByRole('textbox', { name: 'Repository auf GitHub' });

    // Ein Repo, das es nicht gibt: Klartext unter dem Feld, kein Dialog.
    await field.fill('mycel/fehlt');
    await field.press('Enter');
    await expect(install).toContainText('gibt es auf GitHub nicht');

    await field.fill('https://github.com/mycel/probe');
    await install.getByRole('button', { name: 'Installieren …' }).click();
    const prompt = window.locator('.modal.mycel-install-prompt');
    await expect(prompt).toContainText('github.com/mycel/probe, Release 1.2.0');
    await expect(prompt.getByRole('checkbox')).toBeChecked();
    await prompt.getByRole('button', { name: 'Installieren' }).click();

    // Der Vault war im eingeschränkten Modus: Mycel fragt, ob Plugins laden dürfen.
    await window
      .locator('.modal.mycel-trust-prompt')
      .getByRole('button', { name: 'Vertrauen und aktivieren' })
      .click();
    await expect(window.locator('.status-bar .mycel-installed-probe')).toHaveCount(1);

    const pluginDir = path.join(vault, '.obsidian', 'plugins', 'installed-probe');
    expect(JSON.parse(await readFile(path.join(pluginDir, 'manifest.json'), 'utf8'))).toMatchObject(
      { version: '1.2.0' },
    );
    expect(await readFile(path.join(pluginDir, 'main.js'), 'utf8')).toBe(MAIN);
    expect(
      JSON.parse(await readFile(path.join(vault, '.obsidian', 'community-plugins.json'), 'utf8')),
    ).toEqual(['installed-probe']);
    expect(
      JSON.parse(await readFile(path.join(vault, '.mycel', 'plugin-sources.json'), 'utf8')),
    ).toMatchObject({ 'installed-probe': { repo: 'mycel/probe', version: '1.2.0' } });
    const requested = await app.evaluate(
      () => (globalThis as { __requested?: string[] }).__requested ?? [],
    );
    expect(requested.every((url) => /^https:\/\/(api\.)?github\.com\//.test(url))).toBe(true);

    const row = settings.locator('.mycel-community-plugin[data-plugin-id="installed-probe"]');
    await expect(row).toContainText('Aus github.com/mycel/probe');
    await row.getByRole('button', { name: 'Deinstallieren' }).click();
    await expect(window.locator('.status-bar .mycel-installed-probe')).toHaveCount(0);
    await expect(row).toHaveCount(0);
    await expect(stat(pluginDir)).rejects.toThrow();

    await window
      .locator('.notice-container .notice-action', { hasText: 'Rückgängig' })
      .last()
      .click();
    await expect(window.locator('.status-bar .mycel-installed-probe')).toHaveCount(1);
    await expect(row).toHaveCount(1);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(trash, { recursive: true, force: true });
  }
});
