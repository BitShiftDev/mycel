/**
 * Bauplan 10, Schritt 2: Aufräumen des Smoke-Tests. Liegengebliebene Profile hatten `/tmp`
 * vollgemacht; geprüft wird, dass Ordner und Prozessgruppen wirklich verschwinden.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  cleanupNow,
  liveTempDirs,
  makeTempDir,
  removeTempDir,
  stopProcessTree,
  trackProcess,
} from './cleanup.mjs';

/** @param {number} pid */
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** @param {() => boolean} condition @param {number} timeoutMs */
async function waitFor(condition, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (!condition() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
  return condition();
}

describe('Temp-Ordner', () => {
  it('legt Ordner im Temp-Verzeichnis an und löscht sie wieder', async () => {
    const dir = await makeTempDir('mycel-cleanup-test-');
    expect(path.dirname(dir)).toBe(await realpath(tmpdir()));
    expect(path.basename(dir)).toMatch(/^mycel-cleanup-test-/);
    expect(liveTempDirs()).toContain(dir);

    await removeTempDir(dir);
    expect(existsSync(dir)).toBe(false);
    expect(liveTempDirs()).not.toContain(dir);
  });

  it('räumt beim Beenden auf, was noch übrig ist', async () => {
    const dir = await makeTempDir('mycel-cleanup-test-');
    cleanupNow();
    expect(existsSync(dir)).toBe(false);
    expect(liveTempDirs()).toEqual([]);
  });
});

describe.skipIf(process.platform === 'win32')('stopProcessTree', () => {
  it('beendet auch Kindprozesse, die den Hauptprozess überleben würden', async () => {
    // Wie Electron unter Playwright: eigene Prozessgruppe, darin ein Kind, das weiterliefe.
    const grandchildCode = 'setInterval(() => {}, 1000)';
    const parent = spawn(
      process.execPath,
      [
        '-e',
        `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(grandchildCode)}], { stdio: 'ignore' });
         console.log(c.pid); setInterval(() => {}, 1000);`,
      ],
      { detached: true, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    trackProcess(parent);
    const grandchild = await new Promise((resolve) =>
      parent.stdout.once('data', (data) => resolve(Number.parseInt(String(data), 10))),
    );
    expect(alive(grandchild)).toBe(true);

    await stopProcessTree(parent);
    expect(parent.signalCode).toBe('SIGKILL');
    // Waisen räumt init ab; das kann nach dem Kill einen Augenblick dauern.
    expect(await waitFor(() => !alive(grandchild), 2_000)).toBe(true);
  });

  it('kehrt sofort zurück, wenn der Prozess schon beendet ist', async () => {
    const child = spawn(process.execPath, ['-e', ''], { detached: true, stdio: 'ignore' });
    await new Promise((resolve) => child.once('exit', resolve));
    const started = Date.now();
    await stopProcessTree(child);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
