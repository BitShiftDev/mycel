// Ein Durchlauf des Smoke-Tests (Bauplan 10, Schritt 2): App mit eigenem Profil und Test-Vault
// starten, genau ein Plugin aktivieren und prüfen, ob `onload()` gelingt, was es anmeldet, ob seine
// Views öffnen, ob es sich entladen lässt und welche Konsolenfehler dabei entstehen.
//
// Jedes Plugin bekommt einen eigenen Start der App: Plugins ändern globale Objekte, ein
// gemeinsamer Prozess würde Fehler dem falschen Plugin zuschreiben.
import { _electron as electron } from '@playwright/test';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { makeTempDir, removeTempDir, stopProcessTree, trackProcess } from './cleanup.mjs';
import { commandNotes } from './command-notes.mjs';
import { installProbe, muteSystem, openSettingsTab, readProbe, runCommands } from './deep.mjs';
import { createSmokeVault, readPluginManifest, SMOKE_NOTES } from './vault.mjs';
import { givenViewState } from './view-states.mjs';

/**
 * Höchstens so viele Meldungen je Plugin. Eine Schleife im Plugin erzeugte im dritten Lauf über
 * 160.000 Meldungen und einen Bericht von 56 MB; mehr als die ersten sagt die Flut nicht.
 */
export const MAX_ERRORS_PER_PLUGIN = 50;

/** Schlüssel in `localStorage`, unter dem Mycel das Vertrauen je Vault speichert (`plugin-trust.ts`). */
const PLUGIN_TRUST_KEY = 'mycel.pluginTrust';

/**
 * @typedef {'laden' | 'notiz' | 'views' | 'einstellungen' | 'befehle' | 'entladen'} SmokePhase
 * @typedef {{ phase: SmokePhase, message: string, command?: string }} SmokeError
 * @typedef {{
 *   type: string,
 *   ok: boolean,
 *   error?: string,
 *   given?: import('./view-states.mjs').GivenState,
 * }} SmokeView `given`: Daten, mit denen der Test die View geöffnet hat, statt sie leer zu öffnen
 * @typedef {{
 *   id: string,
 *   name: string,
 *   version?: string,
 *   downloads?: number,
 *   skipped?: string,
 *   timedOut?: boolean,
 *   loaded: boolean,
 *   loadError: string | null,
 *   commands: string[],
 *   views: SmokeView[],
 *   errors: SmokeError[],
 *   missingSymbols: string[],
 *   droppedErrors?: number,
 *   deep?: import('./deep.mjs').DeepResult,
 *   durationMs: number,
 * }} SmokeResult
 * @typedef {{
 *   root: string,
 *   timeoutMs: number,
 *   settleMs: number,
 *   deep?: boolean,
 *   newDesign?: boolean,
 *   electronArgs?: readonly string[],
 * }} SmokeOptions
 */

/** @param {number} ms */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

/**
 * Startet die App mit frischem Profil; `onError` bekommt jeden Konsolenfehler des Renderers.
 * @param {SmokeOptions} options
 * @param {(error: string) => void} onError
 */
async function launchApp(options, onError) {
  const profile = await makeTempDir('mycel-smoke-profile-');
  const app = await electron
    .launch({
      args: [...(options.electronArgs ?? []), options.root],
      cwd: options.root,
      // Fest auf Deutsch: Der Ablauf findet Knöpfe über ihren Text.
      env: {
        ...process.env,
        MYCEL_DEV_SERVER_URL: '',
        MYCEL_USER_DATA_DIR: profile,
        MYCEL_LANGUAGE: 'de',
      },
      timeout: options.timeoutMs,
    })
    .catch(async (error) => {
      await removeTempDir(profile);
      throw error;
    });
  // Das Handle jetzt holen: Nach `app.close()` wirft `app.process()` einen TypeError, weil
  // Playwright das Objekt schon verworfen hat. Genau daran scheiterte früher jedes Aufräumen.
  const child = app.process();
  trackProcess(child);
  const close = async () => {
    await Promise.race([app.close(), sleep(5_000)]).catch(() => {});
    // Hängt `app.close()`, lebt die App noch; erst alle Chromium-Kinder beenden, sonst schreiben
    // sie beim Herunterfahren weiter ins Profil, das gerade gelöscht wird.
    await stopProcessTree(child);
    await removeTempDir(profile);
  };
  try {
    const window = await app.firstWindow();
    window.on('console', (message) => {
      if (message.type() === 'error') onError(message.text());
    });
    window.on('pageerror', (error) => onError(error.stack ?? error.message));
    return { app, window, close };
  } catch (error) {
    await close().catch(warnCleanup);
    throw error;
  }
}

/** @param {unknown} error */
const warnCleanup = (error) => console.warn(`Aufräumen scheiterte: ${messageOf(error)}`);

/**
 * Öffnet den Vault in `vaultRoot` über den ersetzten Ordnerdialog und vertraut ihm vorab, damit
 * der eingeschränkte Modus nicht fragt (Bauplan 6.4). Wartet, bis die Plugins geladen sind.
 * @param {Awaited<ReturnType<typeof launchApp>>} session
 * @param {string} vaultRoot
 * @param {number} timeoutMs
 */
async function openVault({ app, window }, vaultRoot, timeoutMs) {
  await app.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = /** @type {typeof dialog.showOpenDialog} */ (
      /** @type {unknown} */ (async () => ({ canceled: false, filePaths: [root] }))
    );
  }, vaultRoot);
  const openButton = window.getByRole('button', { name: 'Vault öffnen …' });
  await openButton.waitFor({ timeout: timeoutMs });
  await window.evaluate(
    ([key, root]) => localStorage.setItem(key, JSON.stringify({ [root]: true })),
    [PLUGIN_TRUST_KEY, vaultRoot],
  );
  // Ohne Frames (Käfig mit virtuellem Compositor) wird ein Element für `click()` nie „stabil“,
  // und die Startseite blendet ihre Karten ohnehin erst ein; das Ereignis reicht hier.
  await openButton.dispatchEvent('click');
  // `ready` kommt auch, wenn ein langsames Plugin nebenher weiterlädt; gemessen wird erst, wenn
  // keines mehr lädt, sonst zählte es als nicht geladen.
  await window.waitForFunction(
    () => {
      const diagnostics = /** @type {any} */ (window).mycelDiagnostics;
      return (
        diagnostics?.ready === true &&
        !diagnostics.communityPlugins().plugins.some((/** @type {any} */ p) => p.loading)
      );
    },
    null,
    // In Zeitabständen statt je Bild prüfen: Ohne Frames liefe `requestAnimationFrame` nie.
    { timeout: timeoutMs, polling: 200 },
  );
}

/**
 * Führt `task` mit einer gestarteten App aus und beendet sie danach in jedem Fall, auch wenn die
 * Zeit abläuft, während die App noch startet.
 * @template T
 * @param {SmokeOptions} options
 * @param {(error: string) => void} onError
 * @param {(session: Awaited<ReturnType<typeof launchApp>>) => Promise<T>} task
 * @returns {Promise<T>}
 */
async function withApp(options, onError, task) {
  const launching = launchApp(options, onError);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new TimeoutError(`Zeitüberschreitung nach ${options.timeoutMs} ms`)),
      options.timeoutMs,
    );
  });
  try {
    return await Promise.race([launching.then(task), timeout]);
  } finally {
    clearTimeout(timer);
    // Startfehler meldet schon `Promise.race`; ein Fehler beim Aufräumen soll das Ergebnis nicht
    // ersetzen, aber auch nicht still verschwinden.
    const session = await launching.catch(() => null);
    await session?.close().catch(warnCleanup);
  }
}

class TimeoutError extends Error {}

/**
 * Grundlinie: dieselben Schritte ohne Plugin. Fehler, die schon hier auftreten, rechnet der
 * Bericht keinem Plugin zu.
 * @param {SmokeOptions} options
 * @returns {Promise<string[]>}
 */
export async function runBaseline(options) {
  const vaultRoot = await makeTempDir('mycel-smoke-vault-');
  /** @type {string[]} */
  const errors = [];
  try {
    await createSmokeVault(vaultRoot, null, options);
    await withApp(
      options,
      (message) => errors.push(message),
      async (session) => {
        await openVault(session, vaultRoot, options.timeoutMs);
        await exerciseNote(session.window, options.settleMs);
      },
    );
  } finally {
    await removeTempDir(vaultRoot).catch(warnCleanup);
  }
  return errors;
}

/**
 * Öffnet die Startnotiz im Editor und danach in der Leseansicht, damit Editor-Erweiterungen und
 * Post-Processor laufen.
 * @param {import('@playwright/test').Page} window
 * @param {number} settleMs
 */
async function exerciseNote(window, settleMs) {
  await window.evaluate(async () => {
    const { app } = /** @type {any} */ (window);
    await app.workspace.openLinkText('Start', '', false);
  });
  await sleep(settleMs);
  await window.evaluate(() => {
    const { app } = /** @type {any} */ (window);
    app.commands.executeCommandById('markdown:toggle-preview');
  });
  await sleep(settleMs);
}

/**
 * Öffnet eine View des Plugins in einem neuen Tab und schließt ihn wieder.
 * @param {import('@playwright/test').Page} window
 * @param {string} type
 * @param {Record<string, unknown> | undefined} state Daten aus `view-states.mjs`, sonst leer
 * @param {number} settleMs
 * @returns {Promise<SmokeView>}
 */
async function openView(window, type, state, settleMs) {
  return window.evaluate(async ([viewType, viewState, wait]) => {
    const { app } = /** @type {any} */ (window);
    const leaf = app.workspace.getLeaf('tab');
    try {
      await leaf.setViewState({
        type: viewType,
        active: true,
        ...(viewState ? { state: viewState } : {}),
      });
      await new Promise((resolve) => setTimeout(resolve, wait));
      const actual = leaf.view?.getViewType?.();
      if (actual !== viewType) {
        return { type: viewType, ok: false, error: `Tab zeigt "${actual}" statt "${viewType}".` };
      }
      return { type: viewType, ok: true };
    } catch (error) {
      return {
        type: viewType,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      leaf.detach();
    }
  }, /** @type {[string, Record<string, unknown> | undefined, number]} */ ([type, state, settleMs]));
}

/**
 * Testet das Plugin im Ordner `pluginDir`.
 * @param {string} pluginDir
 * @param {SmokeOptions} options
 * @returns {Promise<SmokeResult>}
 */
export async function smokeTestPlugin(pluginDir, options) {
  const started = Date.now();
  const folder = path.basename(pluginDir);
  /** @type {SmokeResult} */
  const result = {
    id: folder,
    name: folder,
    loaded: false,
    loadError: null,
    commands: [],
    views: [],
    errors: [],
    missingSymbols: [],
    durationMs: 0,
  };

  let manifest;
  try {
    manifest = await readPluginManifest(pluginDir);
    await access(path.join(pluginDir, 'main.js')).catch(() => {
      throw new Error('main.js fehlt.');
    });
  } catch (error) {
    return { ...result, skipped: messageOf(error), durationMs: Date.now() - started };
  }
  Object.assign(result, { id: manifest.id, name: manifest.name, version: manifest.version });

  /** @type {SmokePhase} */
  let phase = 'laden';
  /** @type {string | undefined} Der Befehl, der gerade läuft (nur im Tiefentest). */
  let command;
  const vaultRoot = await makeTempDir('mycel-smoke-vault-');
  /** @type {import('./view-states.mjs').VaultFacts} */
  let vault = { commit: null };

  /** @param {Awaited<ReturnType<typeof launchApp>>} session */
  const run = async (session) => {
    const { window } = session;
    await openVault(session, vaultRoot, options.timeoutMs);
    // Plugins erledigen viel in `onLayoutReady` und Zeitgebern; kurz warten, bevor gemessen wird.
    await sleep(options.settleMs);

    const report = await window.evaluate((id) => {
      const diagnostics = /** @type {any} */ (window).mycelDiagnostics.communityPlugins();
      return {
        plugin: diagnostics.plugins.find((/** @type {{ id: string }} */ p) => p.id === id),
        missingSymbols: diagnostics.missingSymbols,
      };
    }, manifest.id);
    result.missingSymbols = report.missingSymbols;
    result.loaded = report.plugin?.loaded === true;
    result.loadError = report.plugin
      ? report.plugin.error
      : 'Plugin taucht in der Verwaltung nicht auf.';
    if (!result.loaded) return;
    result.commands = report.plugin.commands;

    phase = 'notiz';
    await exerciseNote(window, options.settleMs);

    phase = 'views';
    for (const type of report.plugin.viewTypes) {
      // Fehler aus `onOpen` landen über den Workspace in der Konsole, nicht bei `setViewState`.
      const before = result.errors.length;
      const given = givenViewState(manifest.id, type, vault);
      const view = await openView(window, type, given?.state, options.settleMs);
      const logged = result.errors.slice(before)[0];
      result.views.push({
        ...(view.ok && logged ? { type, ok: false, error: logged.message.split('\n')[0] } : view),
        ...(given ? { given } : {}),
      });
    }

    if (options.deep) {
      await muteSystem(session.app);
      phase = 'einstellungen';
      const settings = await openSettingsTab(window, manifest.id, options.settleMs);
      phase = 'befehle';
      const notes = commandNotes(manifest.id);
      result.deep = {
        missing: [],
        settings,
        commands: [],
        ...(notes ? { notesVersion: notes.version } : {}),
      };
      result.deep.commands = await runCommands(
        window,
        manifest.id,
        result.commands,
        SMOKE_NOTES['Start.md'],
        (id) => (command = id),
      );
      command = undefined;
      result.deep.missing = await readProbe(window);
    }

    phase = 'entladen';
    await window.evaluate(
      (id) => /** @type {any} */ (window).mycelDiagnostics.disablePlugin(id),
      manifest.id,
    );
    await sleep(Math.min(options.settleMs, 500));
  };

  try {
    vault = await createSmokeVault(vaultRoot, { dir: pluginDir, id: manifest.id }, options);
    if (options.deep) await installProbe(vaultRoot);
    await withApp(
      options,
      (message) => {
        if (result.errors.length < MAX_ERRORS_PER_PLUGIN) {
          result.errors.push({ phase, message, ...(command === undefined ? {} : { command }) });
        } else result.droppedErrors = (result.droppedErrors ?? 0) + 1;
      },
      run,
    );
  } catch (error) {
    if (error instanceof TimeoutError) result.timedOut = true;
    result.errors.push({ phase, message: `Smoke-Test brach ab: ${messageOf(error)}` });
  } finally {
    await removeTempDir(vaultRoot).catch(warnCleanup);
  }
  result.durationMs = Date.now() - started;
  return result;
}
