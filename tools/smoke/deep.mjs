// Tiefentest (`npm run smoke -- --deep`): führt jeden Befehl eines Plugins in einer Notiz mit
// Auswahl aus, öffnet seinen Einstellungs-Tab und liest die Sonde (`probe-plugin.js`) aus.
//
// Der gewöhnliche Smoke-Test zeigt nur, dass ein Plugin lädt und seine Views öffnen. Ob seine
// Funktionen etwas tun, sagt er nicht; genau dort fallen fehlende Interna auf.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROBE_ID = 'mycel-probe';

/** So lange darf ein Befehl arbeiten, bevor der nächste kommt. */
const COMMAND_SETTLE_MS = 200;

/**
 * Befehle, die das Fenster schließen oder neu laden; danach liefe kein weiterer. Obsidian Git
 * beendet mit `backup-and-close` die App, wenn es fertig ist.
 */
const SKIPPED_COMMANDS =
  /(?:^|:)(?:restart|reload|quit|relaunch)(?:-app|-obsidian)?$|backup-and-close$/i;

/**
 * @typedef {{ id: string, ran: boolean, notices: string[], modal?: string }} DeepCommand
 * @typedef {{
 *   missing: string[],
 *   settings: { shown: boolean, items: number, error?: string } | null,
 *   commands: DeepCommand[],
 * }} DeepResult
 */

/**
 * Legt die Sonde in den Vault und lädt sie vor allen anderen Plugins.
 * @param {string} vaultRoot
 */
export async function installProbe(vaultRoot) {
  const configDir = path.join(vaultRoot, '.obsidian');
  const target = path.join(configDir, 'plugins', PROBE_ID);
  await mkdir(target, { recursive: true });
  await copyFile(
    fileURLToPath(new URL('./probe-plugin.js', import.meta.url)),
    path.join(target, 'main.js'),
  );
  await writeFile(
    path.join(target, 'manifest.json'),
    JSON.stringify({
      id: PROBE_ID,
      name: 'Sonde',
      version: '1.0.0',
      minAppVersion: '1.0.0',
      description: 'Schreibt mit, welche Teile der API ein Plugin vermisst.',
      author: 'Mycel',
    }),
  );
  const listFile = path.join(configDir, 'community-plugins.json');
  const enabled = JSON.parse(await readFile(listFile, 'utf8').catch(() => '[]'));
  await writeFile(listFile, JSON.stringify([PROBE_ID, ...enabled]));
}

/**
 * Ersetzt, was aus der App herausführt: Dialoge des Systems antworten „abgebrochen“, Links und
 * Dateien öffnen sich nicht in anderen Programmen.
 * @param {import('@playwright/test').ElectronApplication} app
 */
export async function muteSystem(app) {
  await app.evaluate(({ dialog, shell }) => {
    const cancelled = async () => ({ canceled: true, filePaths: [], filePath: '', response: 0 });
    for (const name of ['showOpenDialog', 'showSaveDialog', 'showMessageBox']) {
      /** @type {any} */ (dialog)[name] = cancelled;
    }
    /** @type {any} */ (dialog).showMessageBoxSync = () => 0;
    /** @type {any} */ (dialog).showErrorBox = () => {};
    /** @type {any} */ (shell).openExternal = async () => {};
    /** @type {any} */ (shell).openPath = async () => '';
    /** @type {any} */ (shell).showItemInFolder = () => {};
  });
}

/**
 * Öffnet den Einstellungs-Tab des Plugins und zählt seine Zeilen.
 * @param {import('@playwright/test').Page} window
 * @param {string} id
 * @param {number} settleMs
 * @returns {Promise<DeepResult['settings']>}
 */
export async function openSettingsTab(window, id, settleMs) {
  return window.evaluate(async ([pluginId, wait]) => {
    const { app } = /** @type {any} */ (window);
    const tab = app.setting.pluginTabs.find(
      (/** @type {any} */ t) => (t.plugin?.manifest?.id ?? t.id) === pluginId,
    );
    if (!tab) return null;
    try {
      app.setting.open();
      app.setting.openTabById(pluginId);
      await new Promise((resolve) => setTimeout(resolve, wait));
      const items = tab.containerEl.querySelectorAll('*').length;
      app.setting.close();
      return { shown: items > 0, items };
    } catch (error) {
      return { shown: false, items: 0, error: String(error) };
    }
  }, /** @type {[string, number]} */ ([id, settleMs]));
}

/**
 * Führt einen Befehl in frisch geöffneter Startnotiz mit markiertem Wort aus und räumt danach
 * Dialoge, Menüs und zusätzliche Tabs weg.
 * @param {import('@playwright/test').Page} window
 * @param {string} id
 * @param {string} note Inhalt der Startnotiz, vor jedem Befehl wiederhergestellt
 * @returns {Promise<DeepCommand>}
 */
async function runCommand(window, id, note) {
  return window.evaluate(async ([commandId, content, wait]) => {
    const { app } = /** @type {any} */ (window);
    const pause = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const { workspace, vault } = app;
    /** @type {any[]} */
    const extra = [];
    workspace.iterateRootLeaves((/** @type {any} */ leaf) => extra.push(leaf));
    for (const leaf of extra.slice(1)) leaf.detach();
    const file = vault.getFileByPath('Start.md') ?? (await vault.create('Start.md', content));
    const leaf = workspace.getLeaf(false);
    await leaf.openFile(file, { state: { mode: 'source' } });
    workspace.setActiveLeaf(leaf, { focus: true });
    const editor = leaf.view.editor;
    if (editor) {
      if (editor.getValue() !== content) editor.setValue(content);
      const line = content
        .split('\n')
        .findIndex((/** @type {string} */ l) => l.startsWith('Ein Absatz'));
      editor.setSelection({ line, ch: 4 }, { line, ch: 10 });
      editor.focus();
    }
    for (const el of document.querySelectorAll('.notice')) el.remove();
    let ran = false;
    /** @type {string | undefined} */
    let error;
    try {
      ran = app.commands.executeCommandById(commandId) !== false;
    } catch (cause) {
      error = cause instanceof Error ? (cause.stack ?? cause.message) : String(cause);
      console.error(error);
    }
    await pause(wait);
    const notices = [...document.querySelectorAll('.notice')].map((el) =>
      (el.textContent ?? '').trim().slice(0, 200),
    );
    const modalEl = document.querySelector('.modal, .prompt');
    const modal = modalEl ? (modalEl.textContent ?? '').trim().slice(0, 120) : undefined;
    for (let i = 0; i < 4 && document.querySelector('.modal, .prompt, .menu'); i++) {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      await pause(20);
    }
    /** @type {HTMLElement | null} */ (document.querySelector('.modal-bg'))?.click();
    // Eigene Fenster schließen: Excalidraw räumt beim Entladen nur auf, wenn keins mehr offen ist.
    /** @type {any[]} */
    const popouts = [];
    workspace.iterateAllLeaves((/** @type {any} */ item) => {
      if (item.getContainer() !== workspace.rootSplit) popouts.push(item);
    });
    for (const item of popouts) item.detach();
    return { id: commandId, ran, notices, ...(modal === undefined ? {} : { modal }) };
  }, /** @type {[string, string, number]} */ ([id, note, COMMAND_SETTLE_MS]));
}

/**
 * @param {import('@playwright/test').Page} window
 * @param {readonly string[]} commands
 * @param {string} note
 * @param {(id: string) => void} onCommand
 * @returns {Promise<DeepCommand[]>}
 */
export async function runCommands(window, commands, note, onCommand) {
  /** @type {DeepCommand[]} */
  const results = [];
  for (const id of commands) {
    if (SKIPPED_COMMANDS.test(id)) continue;
    onCommand(id);
    results.push(await runCommand(window, id, note));
  }
  return results;
}

/** @param {import('@playwright/test').Page} window @returns {Promise<string[]>} */
export async function readProbe(window) {
  return window.evaluate(() => /** @type {any} */ (window).mycelProbe?.missing() ?? []);
}
