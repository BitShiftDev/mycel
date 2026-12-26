// Startet die Playwright-Tests gegen Electron, unter Linux standardmäßig unsichtbar in einem
// X-Server ohne Bildschirm (Xvfb), damit ein Lauf keine Fenster auf dem Desktop öffnet und nicht
// mit Maus und Tastatur des Nutzers kollidiert. `--headed` zeigt die Fenster.
//
// Xvfb statt Chromiums `--ozone-platform=headless`: Das stürzt auf dem KDE-Desktop mit SIGSEGV ab
// (siehe Screenshots in DEVELOPMENT.local.md), und unter Xvfb zeichnet Chromium wie in der CI.
import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Bildschirm des X-Servers; die Voreinstellung von xvfb-run (640 × 480, 8 Bit) ist zu klein. */
export const XVFB_SCREEN = '1920x1080x24';

export const HEADED_FLAG = '--headed';

/**
 * Legt fest, wie Playwright gestartet wird.
 *
 * @param {{
 *   platform: NodeJS.Platform,
 *   args: readonly string[],
 *   env: Readonly<Record<string, string | undefined>>,
 *   hasXvfbRun: boolean,
 *   node: string,
 *   playwrightCli: string,
 * }} options
 * @returns {{ command: string, args: string[], env: Record<string, string | undefined>, note?: string }
 *   | { error: string }}
 */
export function planE2eRun({ platform, args, env, hasXvfbRun, node, playwrightCli }) {
  const headed = args.includes(HEADED_FLAG);
  const playwrightArgs = [playwrightCli, 'test', ...args.filter((arg) => arg !== HEADED_FLAG)];

  if (headed || platform !== 'linux') {
    return {
      command: node,
      args: playwrightArgs,
      env: { ...env },
      ...(headed
        ? {}
        : { note: 'Unsichtbar laufen die Tests nur unter Linux (Xvfb); die Fenster erscheinen kurz.' }),
    };
  }

  if (!hasXvfbRun) {
    return {
      error:
        'xvfb-run fehlt, ohne das laufen die Tests nicht unsichtbar. Paket `xvfb` installieren ' +
        '(Arch: `xorg-server-xvfb`) oder mit sichtbaren Fenstern starten: `npm run test:e2e:headed`.',
    };
  }

  // Ohne `WAYLAND_DISPLAY` und mit `XDG_SESSION_TYPE=x11`: In einer Wayland-Sitzung wählt Electron
  // sonst Wayland und startet ohne dessen Display nicht.
  const { WAYLAND_DISPLAY: _wayland, ...rest } = env;
  return {
    command: 'xvfb-run',
    args: ['--auto-servernum', `--server-args=-screen 0 ${XVFB_SCREEN}`, '--', node, ...playwrightArgs],
    env: { ...rest, XDG_SESSION_TYPE: 'x11' },
  };
}

/**
 * Ob ein Programm `name` in den Ordnern aus `path` (`PATH`) liegt.
 * @param {string} name
 * @param {string | undefined} path
 */
export function onPath(name, path) {
  return (path ?? '').split(delimiter).some((dir) => {
    if (!dir) return false;
    try {
      accessSync(join(dir, name), constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const plan = planE2eRun({
    platform: process.platform,
    args: process.argv.slice(2),
    env: process.env,
    hasXvfbRun: process.platform === 'linux' && onPath('xvfb-run', process.env['PATH']),
    node: process.execPath,
    playwrightCli: createRequire(import.meta.url).resolve('@playwright/test/cli'),
  });
  if ('error' in plan) {
    console.error(plan.error);
    process.exit(1);
  }
  if (plan.note) console.log(plan.note);
  const child = spawn(plan.command, plan.args, { stdio: 'inherit', env: plan.env });
  child.on('error', (error) => {
    console.error(`Playwright ließ sich nicht starten: ${error.message}`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}
