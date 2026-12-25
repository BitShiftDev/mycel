// Smoke-Test ohne Netz und ohne Umgebungsvariablen (`npm run smoke -- --offline`, nur Linux): Der
// Lauf startet sich selbst noch einmal in eigenen Namensräumen für Netz und Prozesse. So hängt die
// Quote nicht an der Internetverbindung des Rechners, und fremder Plugin-Code findet weder ein Netz
// noch Zugangsdaten in seiner Umgebung oder in der eines anderen Prozesses.
//
// Dateien schützt das nicht: Plugin-Code liest und schreibt weiter, was der Nutzer darf.
import { execFile, spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { onPath, XVFB_SCREEN } from '../e2e.mjs';
import { makeTempDir, removeTempDir, stopProcessTree, trackProcess } from './cleanup.mjs';

/** Sagt dem inneren Lauf, dass er schon abgeschottet ist. */
export const ISOLATED_ENV = 'MYCEL_SMOKE_ISOLATED';

const INIT = fileURLToPath(new URL('./offline-init.py', import.meta.url));

/**
 * Optionen für `unshare`. Der eigene Prozessraum verdeckt `/proc/<pid>/environ` der übrigen
 * Prozesse und beendet am Ende alles, was ein Plugin gestartet hat.
 * @param {number} uid Ohne root braucht es dazu einen eigenen Nutzerraum mit derselben Nutzer-ID.
 */
export function unshareArgs(uid) {
  return [
    ...(uid === 0 ? [] : ['--user', '--map-current-user', '--keep-caps']),
    '--net',
    '--pid',
    '--fork',
    '--kill-child',
    '--mount-proc',
  ];
}

/**
 * Legt fest, wie der abgeschottete Lauf startet.
 * @param {{
 *   platform: NodeJS.Platform,
 *   uid: number,
 *   headless: boolean,
 *   hasXvfbRun: boolean,
 *   searchPath: string | undefined,
 *   dir: string,
 *   command: readonly string[],
 * }} options `dir`: Ordner für Heimat- und Temp-Ordner des Laufs, `command`: der innere Aufruf
 * @returns {{ command: string, args: string[], env: Record<string, string> } | { error: string }}
 */
export function planOfflineRun(options) {
  const { platform, uid, headless, hasXvfbRun, searchPath, dir, command } = options;
  if (platform !== 'linux') return { error: '--offline gibt es nur unter Linux.' };
  if (!headless && !hasXvfbRun) {
    return {
      error:
        'xvfb-run fehlt, ohne Umgebungsvariablen findet die App keinen Bildschirm. Paket `xvfb` ' +
        'installieren (Arch: `xorg-server-xvfb`) oder `--headless` ergänzen.',
    };
  }
  const xvfb = ['xvfb-run', '--auto-servernum', `--server-args=-screen 0 ${XVFB_SCREEN}`, '--'];
  return {
    command: 'unshare',
    args: [...unshareArgs(uid), '--', 'python3', '-I', INIT, ...(headless ? [] : xvfb), ...command],
    env: {
      PATH: searchPath ?? '/usr/bin:/bin',
      HOME: path.join(dir, 'home'),
      TMPDIR: path.join(dir, 'tmp'),
      // Wie in `tools/e2e.mjs`, damit Electron nicht nach Wayland sucht.
      ...(headless ? {} : { XDG_SESSION_TYPE: 'x11' }),
      [ISOLATED_ENV]: '1',
    },
  };
}

/** Ob dieser Prozess schon der abgeschottete Lauf ist. Wirft, wenn er trotzdem ein Netz sieht. */
export function isIsolated() {
  if (process.env[ISOLATED_ENV] !== '1') return false;
  const outside = Object.entries(networkInterfaces())
    .filter(([, addresses]) => addresses?.some((address) => !address.internal))
    .map(([name]) => name);
  if (outside.length > 0) {
    throw new Error(`--offline: Das Netz ist noch erreichbar (${outside.join(', ')}).`);
  }
  return true;
}

/**
 * Startet `command` abgeschottet, wartet auf das Ende und gibt den Exit-Code zurück.
 * @param {readonly string[]} command
 * @param {{ headless: boolean }} options
 * @returns {Promise<number>}
 */
export async function runOffline(command, { headless }) {
  const dir = await makeTempDir('mycel-offline-');
  try {
    const uid = process.getuid?.() ?? 0;
    const plan = planOfflineRun({
      platform: process.platform,
      uid,
      headless,
      hasXvfbRun: onPath('xvfb-run', process.env['PATH']),
      searchPath: process.env['PATH'],
      dir,
      command,
    });
    if ('error' in plan) throw new Error(plan.error);
    await promisify(execFile)('unshare', [
      ...unshareArgs(uid),
      '--',
      'python3',
      '-I',
      '-c',
      '',
    ]).catch((error) => {
      throw new Error(
        '--offline braucht `unshare` (util-linux), Python 3 und die Erlaubnis, Namensräume ' +
          'anzulegen. Ubuntu sperrt sie, bis `kernel.apparmor_restrict_unprivileged_userns` auf 0 ' +
          `steht. Meldung: ${String(error?.stderr || error?.message).trim()}`,
      );
    });
    // Das Paket `electron` lädt sein Programm erst beim ersten Zugriff; drinnen gäbe es kein Netz.
    createRequire(import.meta.url)('electron');
    await mkdir(path.join(dir, 'home'));
    await mkdir(path.join(dir, 'tmp'));

    // Eigene Prozessgruppe: Bei einem Abbruch beendet das Aufräumen `unshare`, und mit ihm endet
    // jeder Prozess darin. Erst danach verschwindet der Ordner samt allen Profilen.
    const child = spawn(plan.command, plan.args, {
      env: plan.env,
      stdio: ['ignore', 'inherit', 'inherit'],
      detached: true,
    });
    trackProcess(child);
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (exitCode) => resolve(exitCode ?? 1));
    });
    await stopProcessTree(child);
    return code;
  } finally {
    await removeTempDir(dir);
  }
}
