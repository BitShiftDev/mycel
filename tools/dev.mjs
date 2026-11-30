// Entwicklungsmodus: Main-Prozess im Watch-Modus bauen, Angular-Dev-Server starten,
// sobald er antwortet Electron öffnen. Beenden von Electron beendet alles.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { buildMain } from './build-main.mjs';

const port = Number(process.env['MYCEL_DEV_PORT'] ?? 4200);
const devServerUrl = `http://localhost:${port}/`;
const electronPath = /** @type {string} */ (createRequire(import.meta.url)('electron'));
const isWindows = process.platform === 'win32';

const mainBuild = await buildMain({ watch: true });

const ngServe = spawn('npx', ['ng', 'serve', '--port', String(port)], {
  stdio: 'inherit',
  shell: isWindows,
});

await waitForServer(devServerUrl, 120_000);

const electron = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, MYCEL_DEV_SERVER_URL: devServerUrl },
});

electron.on('exit', async (code) => {
  ngServe.kill();
  await mainBuild?.dispose();
  process.exit(code ?? 0);
});

/**
 * @param {string} url
 * @param {number} timeoutMs
 */
async function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Server läuft noch nicht.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  ngServe.kill();
  throw new Error(`Angular-Dev-Server unter ${url} antwortet nicht nach ${timeoutMs / 1000} s.`);
}
