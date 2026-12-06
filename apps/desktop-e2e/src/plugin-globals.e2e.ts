import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Ein Plugin, das in die Statusleiste schreibt, was es von `window.electron.remote`, `i18next`,
 * `loadPixi`, einem unbekannten synchronen IPC-Kanal und `SharedArrayBuffer` bekommt: Das geht über
 * den Main-Prozess und die mitgelieferten Dateien und lässt sich nur in der laufenden App prüfen.
 */
const MAIN_JS = `
const { Plugin, loadPixi } = require('obsidian');
module.exports = class extends Plugin {
  async onload() {
    const { remote } = require('electron');
    const el = this.addStatusBarItem();
    el.addClass('mycel-globals');
    const pixi = await loadPixi();
    el.setText(JSON.stringify({
      sameGlobal: window.electron.remote === remote,
      native: Object.keys(require('electron')).includes('ipcRenderer'),
      maximized: typeof remote.getCurrentWindow().isMaximized(),
      userData: remote.app.getPath('userData').length > 0,
      i18next: typeof window.i18next.createInstance,
      pixi: typeof pixi.Application,
      unknownChannel: require('electron').ipcRenderer.sendSync('cli', null),
      sharedMemory: typeof SharedArrayBuffer,
    }));
  }
};
`;

const MANIFEST = {
  id: 'mycel-globals',
  name: 'Mycel Globals',
  version: '1.0.0',
  minAppVersion: '1.16.0',
  author: 'Mycel',
  description: 'Prüft globale Helfer.',
};

test('Plugins erreichen remote, i18next und PixiJS', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-globals-'));
  try {
    const pluginDir = path.join(root, '.obsidian', 'plugins', MANIFEST.id);
    await mkdir(pluginDir, { recursive: true });
    await writeFile(path.join(pluginDir, 'manifest.json'), JSON.stringify(MANIFEST));
    await writeFile(path.join(pluginDir, 'main.js'), MAIN_JS);
    await writeFile(
      path.join(root, '.obsidian', 'community-plugins.json'),
      JSON.stringify([MANIFEST.id]),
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

    await expect(window.locator('.status-bar .mycel-globals')).toHaveText(
      JSON.stringify({
        sameGlobal: true,
        native: true,
        maximized: 'boolean',
        userData: true,
        i18next: 'function',
        pixi: 'function',
        unknownChannel: null,
        sharedMemory: 'function',
      }),
    );
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
