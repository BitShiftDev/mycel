// Aufräumen für den Smoke-Test (Bauplan 10, Schritt 2): Jeder Lauf legt ein Profil von rund 15 MB
// und einen Vault im Temp-Ordner an. Bleiben sie liegen, ist ein tmpfs-`/tmp` nach einigen hundert
// Läufen voll, und danach scheitern auch die E2E-Tests mit ENOSPC.
//
// Darum merkt sich dieses Modul jeden angelegten Ordner und jede gestartete Electron-Prozessgruppe
// und räumt beides auch dann ab, wenn der Lauf abbricht, mit Strg+C oder SIGTERM beendet wird
// (etwa durch das Zeitlimit von `execFile` im E2E-Test).
import { rmSync } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Wie oft `rm` es erneut versucht, wenn ein Prozess gerade noch eine Datei anlegt (ENOTEMPTY). */
const RM_OPTIONS = { recursive: true, force: true, maxRetries: 10, retryDelay: 100 };

/** Noch nicht gelöschte Temp-Ordner. */
const liveDirs = new Set();
/**
 * Gestartete Electron-Prozesse, deren Gruppe vielleicht noch lebt.
 * @type {Set<import('node:child_process').ChildProcess>}
 */
const liveProcesses = new Set();

let handlersInstalled = false;

/**
 * Legt einen Temp-Ordner mit `prefix` an und gibt den echten Pfad zurück (ohne Symlinks, damit
 * Vergleiche mit Pfaden aus der App passen). Der Ordner wird spätestens beim Beenden gelöscht.
 * @param {string} prefix
 */
export async function makeTempDir(prefix) {
  installExitHandlers();
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), prefix)));
  liveDirs.add(dir);
  return dir;
}

/**
 * Löscht einen Ordner aus `makeTempDir`. Fehler wirft die Funktion weiter, statt sie zu
 * verschlucken: Ein still gescheitertes `rm` hat 545 Profile in `/tmp` liegen lassen.
 * @param {string} dir
 */
export async function removeTempDir(dir) {
  await rm(dir, RM_OPTIONS);
  liveDirs.delete(dir);
}

/**
 * Merkt sich einen gestarteten Prozess, damit `stopProcessTree` und das Aufräumen beim Beenden
 * ihn samt Kindern beenden können.
 * @param {import('node:child_process').ChildProcess} child
 */
export function trackProcess(child) {
  installExitHandlers();
  liveProcesses.add(child);
}

/**
 * Beendet den Prozess und alle Prozesse seiner Gruppe (GPU, Zygote, Renderer, Netzwerkdienst)
 * und wartet, bis sie weg sind. Erst danach darf das Profil gelöscht werden, sonst legen
 * Chromium-Kinder beim Herunterfahren neue Dateien darin an.
 *
 * Playwright startet Electron unter Linux und macOS mit `detached: true`; der Hauptprozess führt
 * also eine eigene Prozessgruppe an, und `kill(-pid)` trifft alle Kinder.
 * @param {import('node:child_process').ChildProcess} child
 * @param {number} [timeoutMs]
 */
export async function stopProcessTree(child, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  if (child.exitCode === null && child.signalCode === null) {
    const exited = new Promise((resolve) => child.once('exit', resolve));
    killGroup(child, 'SIGKILL');
    await Promise.race([exited, sleep(Math.max(0, deadline - Date.now()))]);
  }
  // Kinder können den Hauptprozess kurz überleben, auch wenn er sauber beendet wurde.
  while (groupAlive(child) && Date.now() < deadline) {
    killGroup(child, 'SIGKILL');
    await sleep(50);
  }
  liveProcesses.delete(child);
}

/**
 * Räumt synchron alles ab, was noch lebt. Läuft im `exit`-Ereignis, in dem nichts Asynchrones
 * mehr ausgeführt wird.
 */
export function cleanupNow() {
  for (const child of liveProcesses) killGroup(child, 'SIGKILL');
  liveProcesses.clear();
  for (const dir of liveDirs) {
    try {
      rmSync(dir, RM_OPTIONS);
    } catch (error) {
      console.warn(
        `Konnte ${dir} nicht löschen: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
  liveDirs.clear();
}

/** Ordner, die noch nicht gelöscht sind; nur für Tests. */
export function liveTempDirs() {
  return [...liveDirs];
}

/**
 * Hängt das Aufräumen an `exit`, SIGINT und SIGTERM. Ohne eigenen Signal-Handler beendet Node den
 * Prozess bei Strg+C sofort, ohne `exit` auszulösen; Playwrights Handler gibt es nur, solange eine
 * App läuft.
 */
function installExitHandlers() {
  if (handlersInstalled) return;
  handlersInstalled = true;
  process.once('exit', cleanupNow);
  for (const [signal, code] of /** @type {const} */ ([
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ])) {
    process.once(signal, () => {
      cleanupNow();
      process.exit(code);
    });
  }
}

/**
 * @param {import('node:child_process').ChildProcess} child
 * @param {NodeJS.Signals | 0} signal
 */
function killGroup(child, signal) {
  if (child.pid === undefined) return;
  try {
    // Unter Windows gibt es keine Prozessgruppen; dort bleibt nur der Hauptprozess.
    if (process.platform === 'win32') child.kill(signal || undefined);
    else process.kill(-child.pid, signal);
  } catch {
    // ESRCH: Die Gruppe ist schon leer.
  }
}

/** @param {import('node:child_process').ChildProcess} child */
function groupAlive(child) {
  if (child.pid === undefined) return false;
  if (process.platform === 'win32') return child.exitCode === null && child.signalCode === null;
  try {
    process.kill(-child.pid, 0);
    return true;
  } catch {
    // ESRCH: leer. EPERM: Die Gruppen-ID gehört inzwischen fremden Prozessen; die eigenen sind weg.
    return false;
  }
}

/** @param {number} ms */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
