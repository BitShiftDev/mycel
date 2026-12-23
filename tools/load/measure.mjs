// Messung gegen die gebaute App (Bauplan 10, Schritt 5): öffnet einen großen Vault, tippt in eine
// Notiz, sucht, öffnet Bases und den Graphen und misst jeweils, wie lange es dauert und ob die
// Oberfläche dabei stockt. Gemessen wird im Renderer (`performance.now()`), nicht von außen: So
// zählt nicht die Zeit, die Playwright für seine Befehle braucht.
//
// Jeder Abschnitt fängt eigene Fehler ab und steht dann mit `error` im Ergebnis; ein Graph, der
// nicht aufgeht, soll die Zahlen für Start und Suche nicht verschlucken.
import { _electron as electron } from '@playwright/test';
import os from 'node:os';
import { makeTempDir, removeTempDir, stopProcessTree, trackProcess } from '../smoke/cleanup.mjs';
import { describeSamples } from './report.mjs';
import { BASE_ALL, BASE_OPEN, TYPING_NOTE } from './vault.mjs';

/**
 * @typedef {{
 *   root: string,
 *   timeoutMs: number,
 *   electronArgs?: readonly string[],
 *   typingChars?: number,
 *   searchRuns?: number,
 *   log?: (line: string) => void,
 * }} MeasureOptions
 * @typedef {{ error?: string }} Section
 */

/** @param {number} ms */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

/**
 * Hilfen im Renderer. Sie stehen als Funktion, die Playwright einmal in die Seite schickt; alles
 * hängt an `window.__load`. Zeiten sind `performance.now()` des Renderers.
 *
 * - `arm(name, predicate)` startet eine Messung: Sie beginnt mit dem nächsten Klick oder
 *   Tastendruck und endet im ersten gezeichneten Bild, in dem `predicate()` wahr ist. Der Aufruf
 *   kommt vor dem Auslöser, damit ein schnelles Ergebnis nicht erst beim Abfragen „entsteht“.
 * - Tippen: je `input` ein Eintrag in `samples` (siehe `latencySamples`).
 * - Die Suchanfragen an den Index-Worker werden mitgezeitet (`searchWorker`).
 */
function installProbe() {
  /** @type {any} */
  const state = {
    pending: {},
    openClick: undefined,
    tree: null,
    treePainted: null,
    index: null,
    recording: false,
    samples: [],
    longTasks: [],
    searchWorker: [],
  };
  /** @type {any} */ (window).__load = state;

  /** Ruft `callback` nach dem nächsten gezeichneten Bild mit `performance.now()` auf. */
  const afterPaint = (/** @type {(t: number) => void} */ callback) =>
    requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => callback(performance.now());
      channel.port2.postMessage(0);
    });
  state.afterPaint = afterPaint;

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        state.longTasks.push({ start: entry.startTime, duration: entry.duration });
      }
    }).observe({ entryTypes: ['longtask'] });
  } catch {
    // Ohne Long-Task-Messung bleibt die Liste leer.
  }

  /** Messungen, die auf ihren Auslöser warten; jeder Klick oder Tastendruck startet alle. */
  /** @type {{ clicked: number | null }[]} */
  const waiting = [];
  const trigger = () => {
    const now = performance.now();
    for (const entry of waiting) entry.clicked ??= now;
  };
  document.addEventListener('click', trigger, true);
  document.addEventListener('keydown', trigger, true);
  document.addEventListener(
    'click',
    () => {
      state.openClick ??= performance.now();
    },
    true,
  );

  state.arm = (
    /** @type {string} */ name,
    /** @type {() => boolean} */ predicate,
    timeoutMs = 60_000,
  ) => {
    const entry = { clicked: /** @type {number | null} */ (null) };
    waiting.push(entry);
    const promise = new Promise((resolve, reject) => {
      const observer = new MutationObserver(() => check());
      const poll = setInterval(() => check(), 20);
      const finish = () => {
        observer.disconnect();
        clearInterval(poll);
        clearTimeout(limit);
        waiting.splice(waiting.indexOf(entry), 1);
      };
      const limit = setTimeout(() => {
        finish();
        reject(new Error(`Zeitüberschreitung nach ${timeoutMs} ms (${name})`));
      }, timeoutMs);
      let done = false;
      const check = () => {
        if (done || entry.clicked === null) return;
        let ok = false;
        try {
          ok = predicate();
        } catch {
          // Das Element ist noch nicht da.
        }
        if (!ok) return;
        done = true;
        finish();
        afterPaint((t) => resolve(t - /** @type {number} */ (entry.clicked)));
      };
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
      });
    });
    promise.catch(() => {});
    state.pending[name] = promise;
  };

  // Start: Baum sichtbar und Index fertig.
  new MutationObserver(() => {
    if (state.tree === null && document.querySelector('.nav-files-container .tree-item-self')) {
      state.tree = performance.now();
      afterPaint((t) => (state.treePainted = t));
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  const indexPoll = setInterval(() => {
    if (state.index !== null) return clearInterval(indexPoll);
    if (/** @type {any} */ (window).app?.metadataCache?.initialized)
      state.index = performance.now();
  }, 10);

  // Tippen: Arbeit je Taste = Zeit bis der Hauptthread wieder frei ist (inkl. Wartezeit in der
  // Schlange) plus Zeit des Bildes (Stil, Layout, Zeichnen). Das Warten auf den nächsten
  // Bildschirmtakt, bis zu 16,7 ms bei 60 Hz, zählt nicht: Es ist keine Arbeit der App.
  let keydownAt = 0;
  document.addEventListener('keydown', (event) => (keydownAt = event.timeStamp), true);
  document.addEventListener(
    'input',
    () => {
      if (!state.recording) return;
      const stamp = keydownAt;
      const sample = { handled: 0, draw: 0, frame: 0 };
      const idle = new MessageChannel();
      idle.port1.onmessage = () => (sample.handled = performance.now() - stamp);
      idle.port2.postMessage(0);
      requestAnimationFrame(() => {
        const frameStart = performance.now();
        const painted = new MessageChannel();
        painted.port1.onmessage = () => {
          const end = performance.now();
          sample.draw = end - frameStart;
          sample.frame = end - stamp;
          state.samples.push(sample);
        };
        painted.port2.postMessage(0);
      });
    },
    true,
  );

  // Suche: Round-Trip zum Index-Worker (Abfrage senden bis Antwort empfangen).
  const sent = new Map();
  const listening = new WeakSet();
  const original = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (/** @type {any} */ data, /** @type {any[]} */ ...rest) {
    if (data?.kind === 'mycel:search-query') {
      sent.set(data.id, performance.now());
      if (!listening.has(this)) {
        listening.add(this);
        this.addEventListener('message', (/** @type {MessageEvent} */ event) => {
          const reply = event.data;
          if (reply?.kind === 'mycel:search-result' && sent.has(reply.id)) {
            state.searchWorker.push({
              ms: performance.now() - sent.get(reply.id),
              hits: reply.hits.length,
            });
            sent.delete(reply.id);
          }
        });
      }
    }
    return original.call(this, data, .../** @type {[Transferable[]]} */ (rest));
  };
}

/**
 * Misst im Renderer, wie lange es vom nächsten Klick oder Tastendruck bis zum ersten gezeichneten
 * Bild dauert, in dem das jeweilige `predicate` wahr ist. Alle Messungen eines Aufrufs starten
 * mit demselben Auslöser (`action`).
 * @param {import('@playwright/test').Page} window
 * @param {Record<string, { predicate: string, timeoutMs: number }>} specs `predicate` ist der
 *   Quelltext eines Ausdrucks `() => boolean`, er läuft im Renderer
 * @param {() => Promise<unknown>} action löst Klick oder Taste aus
 * @returns {Promise<Record<string, { ms: number | null, error?: string }>>}
 */
async function timeActions(window, specs, action) {
  for (const [name, { predicate, timeoutMs }] of Object.entries(specs)) {
    await window.evaluate(
      ([n, source, ms]) =>
        /** @type {any} */ (window).__load.arm(n, (0, eval)(/** @type {string} */ (source)), ms),
      [name, predicate, timeoutMs],
    );
  }
  await action();
  /** @type {Record<string, { ms: number | null, error?: string }>} */
  const results = {};
  for (const name of Object.keys(specs)) results[name] = await collect(window, name);
  return results;
}

/** Wartet auf eine mit `arm` gestartete Messung. */
async function collect(
  /** @type {import('@playwright/test').Page} */ window,
  /** @type {string} */ name,
) {
  /** @type {{ ms: number } | { error: string }} */
  const outcome = await window.evaluate(
    (n) =>
      /** @type {any} */ (window).__load.pending[n].then(
        (/** @type {number} */ ms) => ({ ms }),
        (/** @type {Error} */ error) => ({ error: error.message }),
      ),
    name,
  );
  return 'ms' in outcome ? { ms: outcome.ms } : { ms: null, error: outcome.error };
}

/** Wie `timeActions` mit einer Messung; wirft, wenn sie nicht zustande kommt. */
async function timeAction(
  window,
  /** @type {string} */ name,
  /** @type {string} */ predicate,
  action,
  timeoutMs,
) {
  const result = (await timeActions(window, { [name]: { predicate, timeoutMs } }, action))[name];
  if (result?.ms == null) throw new Error(result?.error ?? `Keine Messung für ${name}`);
  return result.ms;
}

/**
 * @param {import('@playwright/test').Page} window
 * @param {number} chars
 * @param {number} delayMs
 */
async function typeAndCollect(window, chars, delayMs) {
  const text = 'Dies ist ein Satz, der beim Messen getippt wird. '.repeat(4).slice(0, chars);
  await window.evaluate(() => {
    const state = /** @type {any} */ (window).__load;
    state.samples = [];
    state.longTasks = [];
    state.recording = true;
    state.typingStart = performance.now();
  });
  await window.keyboard.type(text, { delay: delayMs });
  // Das letzte Bild abwarten, bevor die Aufzeichnung endet.
  await sleep(300);
  const { samples, longTasks, indexDone } = await window.evaluate(() => {
    const state = /** @type {any} */ (window).__load;
    state.recording = false;
    return {
      samples: state.samples,
      longTasks: state.longTasks.filter(
        (/** @type {{ start: number }} */ task) => task.start >= state.typingStart,
      ),
      indexDone: state.index !== null,
    };
  });
  /** @type {{ handled: number, draw: number, frame: number }[]} */
  const list = samples;
  return {
    chars: text.length,
    work: describeSamples(list.map((sample) => sample.handled + sample.draw)),
    handled: describeSamples(list.map((sample) => sample.handled)),
    frame: describeSamples(list.map((sample) => sample.frame)),
    longTasks: {
      count: longTasks.length,
      maxMs: Math.max(0, ...longTasks.map((/** @type {{ duration: number }} */ t) => t.duration)),
    },
    indexRunning: !indexDone,
  };
}

/**
 * Misst, wie ruckelig die Oberfläche in den nächsten `ms` Millisekunden läuft (Abstand der Bilder).
 * @param {import('@playwright/test').Page} window
 * @param {number} ms
 */
async function sampleFrames(window, ms) {
  /** @type {number[]} */
  const gaps = await window.evaluate(
    (duration) =>
      new Promise((resolve) => {
        const times = /** @type {number[]} */ ([]);
        const step = (/** @type {number} */ now) => {
          times.push(now);
          if (now - /** @type {number} */ (times[0]) < duration) requestAnimationFrame(step);
          else resolve(times.slice(1).map((t, i) => t - /** @type {number} */ (times[i])));
        };
        requestAnimationFrame(step);
      }),
    ms,
  );
  const stats = describeSamples(gaps);
  return { frames: gaps.length, medianMs: stats.median, p95Ms: stats.p95, maxMs: stats.max };
}

/** Prozess- und Heap-Größen in Megabyte. */
async function readMemory(
  /** @type {import('@playwright/test').ElectronApplication} */ app,
  /** @type {import('@playwright/test').Page} */ window,
) {
  const metrics = await app.evaluate(({ app: electronApp }) =>
    electronApp.getAppMetrics().map((m) => ({
      type: m.type,
      workingSetMb: m.memory.workingSetSize / 1024,
    })),
  );
  const heapMb = await window.evaluate(
    () => /** @type {any} */ (performance).memory?.usedJSHeapSize / 1024 / 1024 || 0,
  );
  const sum = (/** @type {(type: string) => boolean} */ filter) =>
    metrics.filter((m) => filter(m.type)).reduce((total, m) => total + m.workingSetMb, 0);
  return {
    totalMb: sum(() => true),
    rendererMb: sum((type) => type === 'Tab'),
    mainMb: sum((type) => type === 'Browser'),
    gpuMb: sum((type) => type === 'GPU'),
    rendererHeapMb: heapMb,
  };
}

/**
 * Führt `task` aus und macht aus einem Fehler einen Eintrag statt eines Abbruchs.
 * @template {object} T
 * @param {string} label
 * @param {MeasureOptions} options
 * @param {() => Promise<T>} task
 * @returns {Promise<T | { error: string }>}
 */
async function section(label, options, task) {
  options.log?.(`  ${label} …`);
  try {
    return await task();
  } catch (error) {
    options.log?.(`  ${label}: ${messageOf(error)}`);
    return { error: messageOf(error) };
  }
}

/** Die sichtbare Ansicht eines Typs im Hauptbereich oder einer Seitenleiste. */
const visibleView = (/** @type {string} */ type) =>
  `.workspace-leaf:not([hidden]) .workspace-leaf-content[data-type="${type}"]`;

/**
 * Misst einen Vault, der unter `vaultRoot` liegt.
 * @param {string} vaultRoot
 * @param {{ probes: readonly import('./vault.mjs').SearchProbe[], notes: number }} vault
 * @param {MeasureOptions} options
 */
export async function measureVault(vaultRoot, vault, options) {
  const profile = await makeTempDir('mycel-load-profile-');
  const launchStart = Date.now();
  const app = await electron
    .launch({
      args: [...(options.electronArgs ?? []), options.root],
      cwd: options.root,
      env: {
        ...process.env,
        MYCEL_DEV_SERVER_URL: '',
        MYCEL_USER_DATA_DIR: profile,
        MYCEL_LANGUAGE: 'de',
        MYCEL_UPDATE_CHECK: 'off',
      },
      timeout: options.timeoutMs,
    })
    .catch(async (error) => {
      await removeTempDir(profile);
      throw error;
    });
  const child = app.process();
  trackProcess(child);
  /** @type {string[]} */
  const consoleErrors = [];
  try {
    const window = await app.firstWindow();
    window.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    window.on('pageerror', (error) => consoleErrors.push(error.message));
    const timeout = options.timeoutMs;
    const openButton = window.getByRole('button', { name: 'Vault öffnen …' });
    await openButton.waitFor({ timeout });
    const appStartMs = Date.now() - launchStart;

    const environment = await app.evaluate(({ app: electronApp }) => ({
      electron: process.versions.electron ?? '',
      chromium: process.versions.chrome ?? '',
      node: process.versions.node ?? '',
      webgl: String(electronApp.getGPUFeatureStatus().webgl ?? ''),
    }));
    await app.evaluate(({ dialog }, root) => {
      dialog.showOpenDialog = /** @type {typeof dialog.showOpenDialog} */ (
        /** @type {unknown} */ (async () => ({ canceled: false, filePaths: [root] }))
      );
    }, vaultRoot);
    await window.evaluate(installProbe);

    // --- Start -------------------------------------------------------------------------------
    options.log?.('  Vault öffnen …');
    await openButton.click();
    await window.waitForFunction(
      () => /** @type {any} */ (window).__load.treePainted !== null,
      null,
      {
        timeout,
      },
    );
    const marks = await window.evaluate(() => {
      const state = /** @type {any} */ (window).__load;
      return { open: state.openClick, tree: state.treePainted };
    });
    /** @type {{ treeMs: number, indexMs: number | null, error?: string }} */
    const start = { treeMs: marks.tree - marks.open, indexMs: null };

    // --- Tippen, solange der Index noch läuft ------------------------------------------------
    const typingChars = options.typingChars ?? 80;
    const noteTitle = TYPING_NOTE.slice(0, -3);
    const noteOpenMs = await section('Notiz öffnen', options, async () => {
      const ms = await timeAction(
        window,
        'note',
        `() => document.querySelector('.workspace-leaf:not([hidden]) .cm-content')?.textContent?.includes('${noteTitle}') === true`,
        () => window.locator(`.mod-left-split [data-path="${TYPING_NOTE}"]`).click(),
        timeout,
      );
      return { ms };
    });
    const focusEditor = async () => {
      await window.locator('.workspace-leaf:not([hidden]) .cm-content').click();
      await window.keyboard.press('Control+End');
    };
    const typingDuringIndex = await section(
      'Tippen während des Index-Aufbaus',
      options,
      async () => {
        await focusEditor();
        return typeAndCollect(window, Math.round(typingChars / 2), 35);
      },
    );

    // --- Index fertig ------------------------------------------------------------------------
    const indexWait = await section('Auf den Index warten', options, async () => {
      await window.waitForFunction(() => /** @type {any} */ (window).__load.index !== null, null, {
        timeout: Math.max(timeout, 120_000),
      });
      return window.evaluate(() => {
        const state = /** @type {any} */ (window).__load;
        return {
          index: /** @type {number} */ (state.index),
          open: /** @type {number} */ (state.openClick),
        };
      });
    });
    if ('error' in indexWait) start.error = indexWait.error;
    else start.indexMs = indexWait.index - indexWait.open;

    // --- Tippen im Ruhezustand ---------------------------------------------------------------
    const typing = await section('Tippen', options, async () => {
      await focusEditor();
      return typeAndCollect(window, typingChars, 35);
    });

    const memoryIdle = await section('Speicher im Ruhezustand', options, () =>
      readMemory(app, window),
    );

    // --- Suche -------------------------------------------------------------------------------
    const runs = options.searchRuns ?? 3;
    const search = await section('Suche', options, async () => {
      await window.keyboard.press('Control+Shift+F');
      const input = window.locator(`${visibleView('search')} input[type="search"]`);
      await input.waitFor({ timeout });
      /** @type {Record<string, { label: string, query: string, expectedFiles: number, files: number | null, totalMs: number[], workerMs: number[], wrong: string | null, drawnFiles: number }>} */
      const results = {};
      for (const probe of vault.probes) {
        const entry = {
          label: probe.label,
          query: probe.query,
          expectedFiles: probe.expectedFiles,
          files: /** @type {number | null} */ (null),
          totalMs: /** @type {number[]} */ ([]),
          workerMs: /** @type {number[]} */ ([]),
          wrong: /** @type {string | null} */ (null),
          drawnFiles: 0,
        };
        results[probe.id] = entry;
        for (let run = 0; run < runs; run++) {
          await input.fill('');
          await window.evaluate(() => /** @type {any} */ (window.__load.searchWorker = []));
          try {
            entry.totalMs.push(
              await timeAction(
                window,
                `search-${probe.id}-${run}`,
                `() => /in\\s+([\\d.]+)\\s+Datei(?:en)?/.exec(document.querySelector('.search-results-result-count')?.textContent ?? '')?.[1]?.replaceAll('.', '') === '${probe.expectedFiles}'`,
                async () => {
                  await input.fill(probe.query);
                  await input.press('Enter');
                },
                timeout,
              ),
            );
          } catch (error) {
            const shown = await window
              .locator('.search-results-result-count')
              .first()
              .textContent({ timeout: 1000 })
              .catch(() => null);
            entry.wrong = `erwartet ${probe.expectedFiles} Dateien, die Ansicht zeigt „${(shown ?? '').replace(/\s+/g, ' ').trim()}“ (${messageOf(error)})`;
            break;
          }
          /** @type {{ ms: number, hits: number }[]} */
          const replies = await window.evaluate(
            () => /** @type {any} */ (window).__load.searchWorker,
          );
          entry.drawnFiles = await window
            .locator(`${visibleView('search')} .search-result`)
            .count();
          const last = replies[replies.length - 1];
          if (last) {
            entry.workerMs.push(last.ms);
            entry.files = last.hits;
          }
        }
      }
      await input.fill('');
      return results;
    });

    const memoryAfterSearch = await section('Speicher nach der Suche', options, () =>
      readMemory(app, window),
    );

    // --- Bases -------------------------------------------------------------------------------
    const bases = await section('Bases', options, async () => {
      const view = visibleView('bases');
      // Die Suche hat den Dateibaum in der Seitenleiste verdeckt.
      await window
        .locator('.mod-left-split .workspace-tab-header[data-type="file-explorer"]')
        .click();
      const open = (/** @type {string} */ file) =>
        window.locator(`.mod-left-split [data-path="${file}"]`).click();
      const countOf = async () => {
        const text = await window.locator(`${view} .bases-result-count`).first().textContent();
        return Number((text ?? '').replace(/\D/g, ''));
      };
      /** @type {string[]} */
      const warnings = [];
      const allMs = await timeAction(
        window,
        'base-all',
        `() => document.querySelectorAll('${view} tbody tr').length > 0 && /\\d/.test(document.querySelector('${view} .bases-result-count')?.textContent ?? '')`,
        () => open(BASE_ALL),
        timeout,
      );
      const rows = await countOf();
      if (rows !== vault.notes) warnings.push(`${rows} Zeilen statt ${vault.notes} Notizen`);
      /** @type {number | null} */
      let sortMs = null;
      try {
        sortMs = await timeAction(
          window,
          'base-sort',
          `() => document.querySelector('${view} th[aria-sort]') !== null`,
          () => window.locator(`${view} th[data-property="note.prio"] button`).first().click(),
          timeout,
        );
      } catch (error) {
        warnings.push(`Sortieren: ${messageOf(error)}`);
      }
      const groupedMs = await timeAction(
        window,
        'base-grouped',
        `() => document.querySelector('${view} .bases-group-name') !== null`,
        () => open(BASE_OPEN),
        timeout,
      );
      return { allMs, rows, sortMs, groupedMs, groupedRows: await countOf(), warnings };
    });

    const memoryAfterBases = await section('Speicher nach Bases', options, () =>
      readMemory(app, window),
    );

    // --- Graph -------------------------------------------------------------------------------
    const graph = await section('Graph', options, async () => {
      const pane = visibleView('graph');
      const status = `document.querySelector('${pane} .graph-status')?.textContent ?? ''`;
      const timings = await timeActions(
        window,
        {
          data: {
            predicate: `() => /^[\\d.]+ Knoten/.test((${status}).trim())`,
            timeoutMs: timeout,
          },
          frame: {
            predicate: `() => Number(document.querySelector('${pane} canvas.graph-canvas')?.getAttribute('data-drawn-nodes') ?? 0) > 0`,
            timeoutMs: timeout,
          },
          // Fertig, sobald „ordnet an …“ erschienen und wieder verschwunden ist.
          layout: {
            predicate: `(() => { let seen = false; return () => { if ((${status}).includes('ordnet an')) { seen = true; return false; } return seen; }; })()`,
            timeoutMs: Math.max(timeout, 120_000),
          },
        },
        () => window.locator('.side-dock-ribbon-action[aria-label="Graph öffnen"]').click(),
      );
      if (timings['frame']?.ms == null) throw new Error(timings['frame']?.error ?? 'Kein Bild');
      const frames = await sampleFrames(window, 2_000);
      const drawn = Number(
        (await window.locator(`${pane} canvas.graph-canvas`).getAttribute('data-drawn-nodes')) ?? 0,
      );
      const text = ((await window.locator(`${pane} .graph-status`).textContent()) ?? '').trim();
      return {
        dataMs: timings['data']?.ms ?? null,
        firstFrameMs: timings['frame'].ms,
        // Ohne Zeit: Das Layout war nach der Wartezeit nicht fertig, oder es lief nie sichtbar.
        layoutMs: timings['layout']?.ms ?? null,
        status: text.replace(/\s+/g, ' '),
        drawnNodes: drawn,
        frames,
      };
    });

    const memoryEnd = await section('Speicher am Ende', options, () => readMemory(app, window));

    return {
      environment: {
        ...environment,
        platform: `${os.type()} ${os.release()}`,
        arch: os.arch(),
        cpu: os.cpus()[0]?.model ?? '',
        cpuCount: os.cpus().length,
        memoryGb: Math.round(os.totalmem() / 1024 ** 3),
      },
      appStartMs,
      start,
      noteOpen: noteOpenMs,
      typingDuringIndex,
      typing,
      search,
      bases,
      graph,
      memoryIdle,
      memoryAfterSearch,
      memoryAfterBases,
      memoryEnd,
      consoleErrors: consoleErrors.slice(0, 20),
    };
  } finally {
    await Promise.race([app.close(), sleep(5_000)]).catch(() => {});
    await stopProcessTree(child);
    await removeTempDir(profile);
  }
}
