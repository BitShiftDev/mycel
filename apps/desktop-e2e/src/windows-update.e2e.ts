import type { ElectronApplication } from '@playwright/test';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, launchMycel, test } from './fixtures';
import {
  closeWindow,
  exitOf,
  findUpdate,
  packages,
  searchUpdate,
  serveRelease,
  typeInNote,
} from './update-fixtures';

/**
 * Update unter Windows mit zwei echten Installern, gebaut und gestartet von `npm run test:update`.
 * Der Installer startet die neue Version ohne die Umgebung des Tests, deshalb benutzen die Tests das
 * echte Profil und laufen nur in der CI.
 */
test.skip(
  !packages || process.platform !== 'win32',
  'Nur unter Windows über `npm run test:update`.',
);
const INSTALL_TIMEOUT_MS = 180_000;
test.setTimeout(300_000);
test.use({ actionTimeout: 20_000 });

const run = promisify(execFile);
const profile = path.join(process.env['APPDATA'] ?? '', 'Mycel');
const updateFolder = path.join(process.env['LOCALAPPDATA'] ?? '', 'mycel-updater');
const installer = path.join(updateFolder, 'update.exe');
const outcomeFile = path.join(profile, 'update-install.json');

let base: string;
let folder: string;
let executable: string;
let vault: string;

/** Führt PowerShell aus und liefert die Ausgabe ohne Leerraum am Rand. */
async function powershell(script: string): Promise<string> {
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-C', script]);
  return stdout.trim();
}

/** `/D` gilt bei NSIS nur als letztes Argument und ohne Anführungszeichen. */
function install(setup: string, target: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(setup, ['/S', '/currentuser', `/D=${target}`], {
      windowsVerbatimArguments: true,
      stdio: 'ignore',
    });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`Der Installer endete mit Code ${code}.`)),
    );
  });
}

/** Programme aus dem Ordner der Installation und der geladene Installer. */
async function running(): Promise<string[]> {
  const names = await powershell(
    `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and ($_.ExecutablePath.StartsWith('${folder}') -or $_.ExecutablePath -eq '${installer}') } | ForEach-Object Name`,
  );
  return names.split(/\s+/).filter(Boolean);
}

/** Version der Programmdatei; Windows kennt dort nur Zahlen, aus `0.2.0-beta.1` wird `0.2.0.0`. */
const installedVersion = () =>
  powershell(`(Get-Item -LiteralPath '${executable}').VersionInfo.ProductVersion`).catch(() => '');

const fileVersion = (version: string) => `${version.split('-')[0]}.0`;

const launch = () => launchMycel('', {}, executable);

async function readyToInstall(app: ElectronApplication, typed?: string) {
  await serveRelease(app);
  const window = await app.firstWindow();
  if (typed) await typeInNote(window, typed);
  const settings = await findUpdate(window);
  await settings.getByRole('button', { name: /^Herunterladen/ }).click();
  await expect(settings).toContainText('ist geladen und geprüft', { timeout: 60_000 });
  await expect(settings).toContainText('ein paar Minuten');
  return settings;
}

test.beforeEach(async () => {
  const temp = await realpath(process.env['RUNNER_TEMP'] ?? process.env['TEMP']!);
  base = await mkdtemp(path.join(temp, 'mycel-update-'));
  // Eigener Ordner mit Leerzeichen und Umlaut: Beides geht auf der Befehlszeile leicht verloren.
  folder = path.join(base, 'Eigene Pröğramme', 'Mycel');
  executable = path.join(folder, 'Mycel.exe');
  vault = path.join(base, 'Vault');
  await mkdir(vault);
  await writeFile(path.join(vault, 'Notiz.md'), 'Anfang');
  await rm(profile, { recursive: true, force: true });
  await mkdir(profile, { recursive: true });
  await writeFile(
    path.join(profile, 'vaults.json'),
    JSON.stringify({
      version: 1,
      vaults: [{ path: vault, name: 'Vault', openedAt: Date.now() }],
    }),
  );
  await writeFile(
    path.join(profile, 'update-check.json'),
    JSON.stringify({ version: 1, enabled: false }),
  );
  await install(packages!.current, folder);
  expect(existsSync(executable)).toBe(true);
});

test.afterEach(async () => {
  await powershell(
    `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${base}') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
  );
  await rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

test('lädt, sichert, installiert im selben Ordner und startet die neue Version', async () => {
  const { version } = packages!;
  const desktop = await powershell(`[Environment]::GetFolderPath('Desktop')`);
  // Wer die Verknüpfung gelöscht hat, will sie nach einem Update nicht wieder.
  await rm(path.join(desktop, 'Mycel.lnk'));

  const app = await launch();
  const settings = await readyToInstall(app, ' ungesichert');
  const exited = exitOf(app);
  await settings.getByRole('button', { name: 'Neu starten und aktualisieren' }).click();
  await exited;
  expect(await readFile(path.join(vault, 'Notiz.md'), 'utf8')).toBe('Anfang ungesichert');

  // Die neue Version löscht das gemerkte Ergebnis, sobald ihre Oberfläche steht.
  await expect
    .poll(() => existsSync(outcomeFile), { timeout: INSTALL_TIMEOUT_MS, intervals: [250] })
    .toBe(false);
  expect(await running()).toContain('Mycel.exe');
  expect(await installedVersion()).toBe(fileVersion(version));
  await expect.poll(() => existsSync(updateFolder), { timeout: 30_000 }).toBe(false);
  expect(existsSync(path.join(desktop, 'Mycel.lnk'))).toBe(false);
  expect(await readdir(path.dirname(folder))).toEqual(['Mycel']);

  await powershell(`Get-Process Mycel | ForEach-Object { [void]$_.CloseMainWindow() }`);
  await expect.poll(running, { timeout: 30_000 }).toEqual([]);
  const updated = await launch();
  expect(await updated.evaluate(({ app: electronApp }) => electronApp.getVersion())).toBe(version);
  await closeWindow(updated);
});

test('installiert erst beim Beenden, auch wenn man Mycel sofort wieder öffnet', async () => {
  const { version } = packages!;
  const app = await launch();
  const settings = await readyToInstall(app);
  await settings.getByRole('button', { name: 'Beim Beenden aktualisieren' }).click();
  await expect(settings).toContainText('Mycel installiert sie beim Beenden.');
  await closeWindow(app);

  // Die alte Version sagt nur Bescheid und geht wieder zu, oder der Installer beendet sie.
  const again = spawn(executable, { stdio: 'ignore' });
  await new Promise<void>((resolve) => {
    again.once('exit', () => resolve());
    again.once('error', () => resolve());
  });
  await expect.poll(running, { timeout: INSTALL_TIMEOUT_MS }).toEqual([]);
  expect(await installedVersion()).toBe(fileVersion(version));

  const updated = await launch();
  await expect(
    (await updated.firstWindow()).locator('.notice', {
      hasText: `Mycel ist jetzt auf Version ${version}.`,
    }),
  ).toBeVisible({ timeout: 30_000 });
  await closeWindow(updated);
});

test('lässt Windows den Installer nicht starten, bleibt die alte Version', async () => {
  const before = await installedVersion();
  const app = await launch();
  const settings = await readyToInstall(app);
  await settings.getByRole('button', { name: 'Beim Beenden aktualisieren' }).click();
  await run('icacls.exe', [installer, '/deny', '*S-1-1-0:(X)']);
  await closeWindow(app);

  const old = await launch();
  await expect(
    (await old.firstWindow()).locator('.notice', {
      hasText: 'Windows hat den Installer nicht gestartet',
    }),
  ).toBeVisible({ timeout: 30_000 });
  expect(await installedVersion()).toBe(before);
  await closeWindow(old);
});

test('eine Kopie des Programmordners aktualisiert sich nicht', async () => {
  const copy = path.join(base, 'Kopie');
  await cp(folder, copy, { recursive: true });
  const app = await launchMycel('', {}, path.join(copy, 'Mycel.exe'));
  await serveRelease(app);
  const settings = await searchUpdate(await app.firstWindow());
  await expect(settings.getByRole('button', { name: 'Release ansehen' })).toBeVisible();
  await expect(settings.getByRole('button', { name: /^Herunterladen/ })).toBeHidden();
  await closeWindow(app);
});
