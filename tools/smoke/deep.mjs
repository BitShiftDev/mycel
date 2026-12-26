// Tiefentest (`npm run smoke -- --deep`): führt jeden Befehl eines Plugins in einer Notiz mit
// Auswahl aus, öffnet seinen Einstellungs-Tab und liest die Sonde (`probe-plugin.js`) aus. Befehle,
// die etwa eine Zeichnung oder Tabelle brauchen, laufen in der Notiz aus `command-notes.mjs`.
//
// Der gewöhnliche Smoke-Test zeigt nur, dass ein Plugin lädt und seine Views öffnen. Ob seine
// Funktionen etwas tun, sagt er nicht; genau dort fallen fehlende Interna auf.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandNotes, commandSituation } from './command-notes.mjs';

export const PROBE_ID = 'mycel-probe';

/** So lange darf ein Befehl arbeiten, bevor der nächste kommt. */
const COMMAND_SETTLE_MS = 200;

/** So lange darf eine Notiz brauchen, bis ihre View und die Elemente darin da sind. */
const SITUATION_TIMEOUT_MS = 10_000;

/**
 * Befehle, die das Fenster schließen oder neu laden; danach liefe kein weiterer. Obsidian Git
 * beendet mit `backup-and-close` die App, wenn es fertig ist.
 */
const SKIPPED_COMMANDS =
  /(?:^|:)(?:restart|reload|quit|relaunch)(?:-app|-obsidian)?$|backup-and-close$/i;

/**
 * @typedef {{
 *   id: string,
 *   ran: boolean,
 *   notices: string[],
 *   modal?: string,
 *   file?: string,
 *   exempt?: string,
 *   problem?: string,
 * }} DeepCommand
 *   `file`: Notiz aus `command-notes.mjs` statt der Startnotiz, `exempt`: Grund, aus dem der Befehl
 *   nicht anlaufen muss, `problem`: warum sich seine Notiz nicht herrichten ließ
 * @typedef {{
 *   missing: string[],
 *   settings: { shown: boolean, items: number, error?: string } | null,
 *   commands: DeepCommand[],
 *   notesVersion?: string,
 * }} DeepResult
 *   `notesVersion`: Fassung des Plugins, für die `command-notes.mjs` geschrieben ist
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
    // Gelöschtes aus dem Test-Vault soll nicht im Papierkorb des Nutzers landen.
    const { rm } = /** @type {any} */ (process).mainModule.require('node:fs/promises');
    /** @type {any} */ (shell).trashItem = (/** @type {string} */ target) =>
      rm(target, { recursive: true });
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
 * Führt einen Befehl in frisch geöffneter Startnotiz mit markiertem Wort aus, oder in der Lage
 * `situation`, und räumt danach Dialoge, Menüs und zusätzliche Tabs weg.
 * @param {import('@playwright/test').Page} window
 * @param {string} id
 * @param {string} note Inhalt der Startnotiz, vor jedem Befehl wiederhergestellt
 * @param {{
 *   prefix: string,
 *   files: Record<string, string>,
 *   situation: import('./command-notes.mjs').CommandSituation,
 * } | null} given `prefix`: ID des Plugins mit Doppelpunkt, `files`: wie `note` wiederhergestellt
 * @returns {Promise<DeepCommand>}
 */
async function runCommand(window, id, note, given) {
  return window.evaluate(async ([commandId, content, setup, wait, timeout]) => {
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

    /** @param {() => boolean} ready @param {string} what */
    const until = async (ready, what) => {
      for (const end = Date.now() + timeout; !ready(); await pause(20)) {
        if (Date.now() > end) throw new Error(what);
      }
    };
    /** Bringt die Dateien auf ihren Ausgangsstand; `true`, wenn etwas zu tun war. */
    const restore = async (/** @type {Record<string, string>} */ files) => {
      let changed = false;
      for (const [path, text] of Object.entries(files)) {
        const existing = vault.getFileByPath(path);
        if (existing && (await vault.read(existing)) === text) continue;
        changed = true;
        await (existing ? vault.modify(existing, text) : vault.create(path, text));
      }
      return changed;
    };
    /** @param {NonNullable<typeof setup>} options */
    const prepare = async ({ prefix, files, situation }) => {
      // Die View des letzten Befehls speichert beim Schließen noch; erst danach bleibt es dabei.
      for (let clean = 0; clean < 2; await pause(50))
        clean = (await restore(files)) ? 0 : clean + 1;
      const { cursor, elements, before } = situation;
      if (situation.file !== file.path) {
        if (situation.beside) {
          const other = workspace.getLeaf('tab');
          await other.openFile(vault.getFileByPath(situation.beside));
          workspace.setActiveLeaf(other, { focus: true });
          await pause(wait);
        }
        // Neuer Tab: Plugins merken sich je Tab, ob er eine Notiz als Markdown zeigt.
        const tab = workspace.getLeaf('tab');
        await tab.openFile(vault.getFileByPath(situation.file), { state: { mode: 'source' } });
        workspace.setActiveLeaf(tab, { focus: true });
        const shows = () => tab.view?.getViewType?.() === situation.view;
        await until(shows, `${situation.file} öffnet nicht als "${situation.view}".`);
        const { ready } = situation;
        if (ready) {
          const found = () => Boolean(tab.view.containerEl.querySelector(ready));
          await until(found, `${situation.file}: "${ready}" erscheint nicht.`);
        }
        if (cursor) {
          const line = tab.view.editor
            .getValue()
            .split('\n')
            .findIndex((/** @type {string} */ l) => l.startsWith(cursor.line));
          if (line < 0) throw new Error(`${situation.file}: Zeile "${cursor.line}" fehlt.`);
          tab.view.editor.setCursor({ line, ch: cursor.ch });
          tab.view.editor.focus();
        }
        if (elements) {
          // Nur Excalidraw: Seine View bietet die Zeichnung unter `excalidrawAPI` an.
          const chosen = () =>
            tab.view
              .getViewElements()
              .filter((/** @type {{ id: string }} */ e) => elements.includes(e.id));
          await until(
            () => Boolean(tab.view.excalidrawAPI) && chosen().length === elements.length,
            `${situation.file}: Elemente ${elements.join(', ')} fehlen.`,
          );
          // Bilder und Einbettungen kommen nach; ein Bild aus dem Netz bleibt ohne Netz aus.
          const loaded = (/** @type {any} */ e) =>
            e.type === 'image'
              ? Boolean(tab.view.excalidrawAPI.getFiles()[e.fileId])
              : e.type !== 'embeddable' || Boolean(tab.view.getEmbeddableLeafElementById(e.id));
          for (let i = 0; i < 100 && !chosen().every(loaded); i++) await pause(20);
          tab.view.excalidrawAPI.selectElements(chosen());
          await until(
            () => tab.view.getViewSelectedElements().length > 0,
            `${situation.file}: Die Auswahl greift nicht.`,
          );
        }
      }
      for (const name of before?.commands ?? []) {
        if (app.commands.executeCommandById(prefix + name) === false) {
          throw new Error(`Der Befehl "${name}" davor lief nicht an.`);
        }
        await pause(wait);
      }
      if (before) {
        const shows = () => workspace.activeLeaf?.view?.getViewType?.() === before.view;
        await until(shows, `${situation.file} zeigt danach nicht "${before.view}".`);
      }
    };
    /** @type {string | undefined} */
    let problem;
    if (setup) {
      await prepare(setup).catch((/** @type {unknown} */ cause) => {
        problem = cause instanceof Error ? cause.message : String(cause);
      });
    }

    for (const el of document.querySelectorAll('.notice')) el.remove();
    let ran = false;
    /** @type {string | undefined} */
    let error;
    try {
      ran = problem === undefined && app.commands.executeCommandById(commandId) !== false;
    } catch (cause) {
      error = cause instanceof Error ? (cause.stack ?? cause.message) : String(cause);
      console.error(error);
    }
    await pause(wait);
    for (const name of setup?.situation.undo ?? []) {
      app.commands.executeCommandById(setup?.prefix + name);
      await pause(wait);
    }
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
    return {
      id: commandId,
      ran,
      notices,
      ...(modal === undefined ? {} : { modal }),
      ...(setup ? { file: setup.situation.file } : {}),
      ...(setup?.situation.exempt === undefined ? {} : { exempt: setup.situation.exempt }),
      ...(problem === undefined ? {} : { problem }),
    };
  }, /** @type {[string, string, typeof given, number, number]} */ ([id, note, given, COMMAND_SETTLE_MS, SITUATION_TIMEOUT_MS]));
}

/**
 * @param {import('@playwright/test').Page} window
 * @param {string} pluginId
 * @param {readonly string[]} commands
 * @param {string} note
 * @param {(id: string) => void} onCommand
 * @returns {Promise<DeepCommand[]>}
 */
export async function runCommands(window, pluginId, commands, note, onCommand) {
  const files = commandNotes(pluginId)?.files ?? {};
  /** @type {DeepCommand[]} */
  const results = [];
  for (const id of commands) {
    if (SKIPPED_COMMANDS.test(id)) continue;
    onCommand(id);
    const situation = commandSituation(pluginId, id);
    const given = situation ? { prefix: `${pluginId}:`, files, situation } : null;
    results.push(await runCommand(window, id, note, given));
  }
  return results;
}

/** @param {import('@playwright/test').Page} window @returns {Promise<string[]>} */
export async function readProbe(window) {
  return window.evaluate(() => /** @type {any} */ (window).mycelProbe?.missing() ?? []);
}
