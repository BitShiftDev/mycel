import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/** `onload()` wartet auf das Layout, das erst nach allen Plugins fertig gemeldet wird. */
const WAITS_FOR_LAYOUT = `
const { Plugin } = require('obsidian');
module.exports = class extends Plugin {
  async onload() {
    await new Promise((resolve) => this.app.workspace.onLayoutReady(resolve));
    this.addStatusBarItem().addClass('mycel-waited');
  }
};
`;

/** `onload()` wird nie fertig. */
const HANGS = `
const { Plugin } = require('obsidian');
module.exports = class extends Plugin {
  onload() {
    return new Promise(() => {});
  }
};
`;

const NEXT = `
const { Plugin } = require('obsidian');
module.exports = class extends Plugin {
  onload() {
    this.addStatusBarItem().addClass('mycel-next');
  }
};
`;

const PLUGINS = [
  ['haengt', 'Hängt', HANGS],
  ['wartet', 'Wartet aufs Layout', WAITS_FOR_LAYOUT],
  ['danach', 'Danach', NEXT],
] as const;

test('Hängende Plugins halten die übrigen nicht auf', async ({ app, window }) => {
  test.setTimeout(60_000);
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-slow-'));
  try {
    for (const [id, name, main] of PLUGINS) {
      const dir = path.join(root, '.obsidian', 'plugins', id);
      await mkdir(dir, { recursive: true });
      const manifest = { id, name, version: '1.0.0', minAppVersion: '1.0.0', author: 'Mycel' };
      await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
      await writeFile(path.join(dir, 'main.js'), main);
    }
    await writeFile(
      path.join(root, '.obsidian', 'community-plugins.json'),
      JSON.stringify(PLUGINS.map(([id]) => id)),
    );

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

    // Nach der Wartezeit je hängendem Plugin laden die folgenden; die Hinweise nennen den Grund.
    const notices = window.locator('.notice-container');
    await expect(notices).toContainText('„Hängt“ braucht länger', { timeout: 15_000 });
    await expect(window.locator('.status-bar .mycel-next')).toHaveCount(1, { timeout: 15_000 });

    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Community-Plugins' }).click();
    const hanging = settings.locator('[data-plugin-id="haengt"]');
    await expect(hanging).toContainText('Startet noch');
    await hanging.locator('.checkbox-container').click();
    await expect(hanging).not.toContainText('Startet noch');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
