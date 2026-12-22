import { chromium, type ElectronApplication, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { expect, launchMycel, test } from './fixtures';

/**
 * Update unter Linux mit zwei echten AppImages, gebaut und gestartet von `npm run test:update`.
 * `npm run test:e2e` überspringt die Tests, weil dort die Pakete fehlen.
 */
interface UpdateTest {
  /** AppImage der laufenden Version und der neueren. */
  readonly current: string;
  readonly next: string;
  /** Ordner mit der signierten Update-Datei. */
  readonly release: string;
  readonly version: string;
}

const setup = process.env['MYCEL_UPDATE_TEST'];
const packages = setup ? (JSON.parse(setup) as UpdateTest) : null;
/** Eigenes Dateisystem mit rund 330 MB, damit der Test eine Platte wirklich füllen kann. */
const smallDisk = process.env['MYCEL_UPDATE_SMALL_DISK'];

test.skip(!packages, 'Nur über `npm run test:update`.');
test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });

async function digest(file: string): Promise<string> {
  const hash = createHash('sha512');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/** Ordner mit der AppImage, Profil und Vault; der Vault steht schon als zuletzt geöffnet da. */
async function prepare(parent = tmpdir()) {
  const { current } = packages!;
  const folder = await mkdtemp(path.join(parent, 'mycel-update-app-'));
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-update-profile-'));
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-update-vault-'));
  const appImage = path.join(folder, 'Mycel.AppImage');
  await copyFile(current, appImage);
  await writeFile(path.join(vault, 'Notiz.md'), 'Anfang');
  await writeFile(
    path.join(profile, 'vaults.json'),
    JSON.stringify({
      version: 1,
      vaults: [{ path: vault, name: path.basename(vault), openedAt: Date.now() }],
    }),
  );
  return {
    folder,
    profile,
    vault,
    appImage,
    launch: () => launchMycel(profile, {}, appImage),
    cleanUp: async () => {
      for (const dir of [folder, profile, vault]) await rm(dir, { recursive: true, force: true });
    },
  };
}

interface TestGlobals {
  /** Bytes, nach denen der Download wartet; `null`, wenn er durchläuft. */
  holdAt: number | null;
}

/** Ersetzt GitHub durch die gebauten Dateien; der Test geht nicht ins Netz. */
async function serveRelease(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ net }, { next, release, version }) => {
    const fs = process.getBuiltinModule('node:fs');
    const nodePath = process.getBuiltinModule('node:path');
    const globals = globalThis as unknown as TestGlobals;
    globals.holdAt = null;
    const repo = 'https://github.com/BitShiftDev/mycel/releases';
    const download = `${repo}/download/v${version}/`;
    const names = ['mycel-update.json', 'mycel-update.json.sig'];
    net.fetch = (async (url: string) => {
      if (url.startsWith('https://api.github.com/repos/BitShiftDev/mycel/releases?')) {
        return new Response(
          JSON.stringify([
            {
              tag_name: `v${version}`,
              html_url: `${repo}/tag/v${version}`,
              prerelease: true,
              draft: false,
              assets: [...names, nodePath.basename(next)].map((name) => ({ name })),
            },
          ]),
        );
      }
      const name = url.slice(download.length);
      if (url.startsWith(download) && names.includes(name)) {
        return new Response(fs.readFileSync(nodePath.join(release, name)));
      }
      if (url !== download + nodePath.basename(next)) throw new TypeError(`Unerwartet: ${url}`);
      const file = fs.openSync(next, 'r');
      let sent = 0;
      return new Response(
        new ReadableStream<Uint8Array>({
          async pull(controller) {
            while (globals.holdAt !== null && sent >= globals.holdAt) {
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
            const chunk = new Uint8Array(1024 * 1024);
            const length = fs.readSync(file, chunk, 0, chunk.length, null);
            sent += length;
            if (length > 0) return controller.enqueue(chunk.subarray(0, length));
            fs.closeSync(file);
            controller.close();
          },
        }),
      );
    }) as typeof net.fetch;
  }, packages!);
}

const holdDownload = (app: ElectronApplication, holdAt: number | null) =>
  app.evaluate((_electron, value) => {
    (globalThis as unknown as TestGlobals).holdAt = value;
  }, holdAt);

/** Öffnet „Über Mycel“ und sucht; danach steht der Knopf zum Herunterladen da. */
async function findUpdate(window: Page) {
  await expect(window.locator('.nav-files-container [data-path="Notiz.md"]')).toBeVisible();
  await window.keyboard.press('Control+Comma');
  const settings = window.locator('.modal.mod-settings');
  await settings.locator('.vertical-tab-nav-item', { hasText: 'Über Mycel' }).click();
  await settings.getByRole('button', { name: 'Jetzt suchen' }).click();
  await expect(settings.getByRole('button', { name: /^Herunterladen \(\d+ MB\)$/ })).toBeVisible();
  return settings;
}

async function typeInNote(window: Page, text: string): Promise<void> {
  await window.locator('.nav-files-container [data-path="Notiz.md"]').click();
  await window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content').click();
  await window.keyboard.press('Control+End');
  await window.keyboard.type(text);
}

const exitOf = (app: ElectronApplication) =>
  new Promise<void>((resolve) => app.process().once('exit', () => resolve()));

/** Schließt das Fenster wie ein Klick auf das Kreuz und wartet auf das Ende des Prozesses. */
async function closeWindow(app: ElectronApplication): Promise<void> {
  const exited = exitOf(app);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
  await exited;
}

/** Ob mit diesem Profil ein Mycel läuft. */
async function isRunning(profile: string): Promise<boolean> {
  try {
    const pid = Number((await readlink(path.join(profile, 'SingletonLock'))).split('-').at(-1));
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('lädt, sichert, ersetzt die AppImage und startet die neue Version', async () => {
  const { version, next } = packages!;
  const { folder, profile, vault, appImage, launch, cleanUp } = await prepare();
  const portFile = path.join(profile, 'DevToolsActivePort');
  try {
    const app = await launch();
    await serveRelease(app);
    const window = await app.firstWindow();
    await typeInNote(window, ' ungesichert');
    const settings = await findUpdate(window);
    await settings.getByRole('button', { name: /^Herunterladen/ }).click();
    const ready = window.locator('.notice', {
      hasText: `Mycel ${version} ist geladen und geprüft.`,
    });
    await expect(ready).toBeVisible({ timeout: 30_000 });
    expect(await digest(appImage)).toBe(await digest(packages!.current));

    await rm(portFile, { force: true });
    const exited = exitOf(app);
    await ready.getByRole('button', { name: 'Neu starten und aktualisieren' }).click();
    await exited;
    expect(await readFile(path.join(vault, 'Notiz.md'), 'utf8')).toBe('Anfang ungesichert');

    // Die neue Version startet von selbst. Playwright kennt sie nicht, erreicht sie aber über den
    // Debug-Port, den sie mit den übrigen Argumenten übernimmt.
    await expect.poll(() => existsSync(portFile), { timeout: 30_000 }).toBe(true);
    const [port] = (await readFile(portFile, 'utf8')).split('\n');
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const context = browser.contexts()[0]!;
    const updated = context.pages()[0] ?? (await context.waitForEvent('page'));
    await expect(
      updated.locator('.notice', { hasText: `Mycel ist jetzt auf Version ${version}.` }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(updated.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content')).toHaveText(
      'Anfang ungesichert',
    );
    expect(await digest(appImage)).toBe(await digest(next));
    // Der Start ist gelungen, also liegt nur noch die neue Version da.
    await expect.poll(() => readdir(folder)).toEqual(['Mycel.AppImage']);

    await updated.evaluate(() => window.close()).catch(() => undefined);
    await expect.poll(() => isRunning(profile), { timeout: 15_000 }).toBe(false);
    await browser.close();
  } finally {
    await cleanUp();
  }
});

test('installiert auf Wunsch erst beim Beenden und behält die alte Version bis zum Start', async () => {
  const { version, current, next } = packages!;
  const { folder, profile, appImage, launch, cleanUp } = await prepare();
  try {
    let app = await launch();
    await serveRelease(app);
    const settings = await findUpdate(await app.firstWindow());
    await settings.getByRole('button', { name: /^Herunterladen/ }).click();
    await settings
      .getByRole('button', { name: 'Beim Beenden aktualisieren' })
      .click({ timeout: 30_000 });
    await expect(settings).toContainText('Mycel installiert sie beim Beenden.');
    await closeWindow(app);

    expect(await digest(appImage)).toBe(await digest(next));
    expect(await digest(path.join(folder, 'Mycel.vorher.AppImage'))).toBe(await digest(current));
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(await isRunning(profile)).toBe(false);

    app = await launch();
    expect(await app.evaluate(({ app: electronApp }) => electronApp.getVersion())).toBe(version);
    await expect(
      (await app.firstWindow()).locator('.notice', { hasText: `jetzt auf Version ${version}` }),
    ).toBeVisible();
    await expect.poll(() => readdir(folder)).toEqual(['Mycel.AppImage']);
    await closeWindow(app);
  } finally {
    await cleanUp();
  }
});

test('ein Abbruch löscht das Geladene, die alte Version bleibt', async () => {
  const { folder, appImage, launch, cleanUp } = await prepare();
  try {
    const app = await launch();
    await serveRelease(app);
    await holdDownload(app, 20 * 1024 * 1024);
    const settings = await findUpdate(await app.firstWindow());
    await settings.getByRole('button', { name: /^Herunterladen/ }).click();
    await expect(settings.getByRole('progressbar')).toBeVisible();
    await expect(settings).toContainText(/Mycel lädt Version .*: \d+ von \d+ MB/);
    expect(await readdir(folder)).toContain('.Mycel.AppImage.update');

    await settings.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(settings.getByRole('button', { name: /^Herunterladen/ })).toBeVisible();
    await expect.poll(() => readdir(folder)).toEqual(['Mycel.AppImage']);
    await closeWindow(app);
    expect(await digest(appImage)).toBe(await digest(packages!.current));
  } finally {
    await cleanUp();
  }
});

test('scheitert das Sichern, bleibt Mycel offen und das Update entfällt', async () => {
  const { folder, profile, vault, appImage, launch, cleanUp } = await prepare();
  try {
    const app = await launch();
    await serveRelease(app);
    const window = await app.firstWindow();
    const settings = await findUpdate(window);
    await settings.getByRole('button', { name: /^Herunterladen/ }).click();
    const restart = settings.getByRole('button', { name: 'Neu starten und aktualisieren' });
    await expect(restart).toBeVisible({ timeout: 30_000 });
    await window.keyboard.press('Escape');

    // Ab jetzt nimmt der Vault nichts mehr an, wie bei einem vollen oder getrennten Laufwerk.
    await app.evaluate(({ dialog }, root) => {
      const promises = process.getBuiltinModule('node:fs/promises');
      const state = globalThis as unknown as { asked: number; restore: () => void };
      const { writeFile: original, open, rename } = promises;
      const refuse = <T extends (...args: never[]) => unknown>(method: T): T =>
        ((...args: Parameters<T>) =>
          args.some((argument) => String(argument).startsWith(root))
            ? Promise.reject(new Error('ENOSPC: no space left on device'))
            : method(...args)) as unknown as T;
      promises.writeFile = refuse(original as never);
      promises.open = refuse(open as never);
      promises.rename = refuse(rename as never);
      state.restore = () => Object.assign(promises, { writeFile: original, open, rename });
      state.asked = 0;
      dialog.showMessageBox = (async () => {
        state.asked++;
        return { response: 0, checkboxChecked: false };
      }) as unknown as typeof dialog.showMessageBox;
    }, vault);
    await typeInNote(window, ' noch nicht gesichert');
    await window
      .locator('.notice')
      .getByRole('button', { name: 'Neu starten und aktualisieren' })
      .click();
    await expect
      .poll(() => app.evaluate(() => (globalThis as unknown as { asked: number }).asked), {
        timeout: 15_000,
      })
      .toBe(1);

    expect(await digest(appImage)).toBe(await digest(packages!.current));
    await app.evaluate(() => (globalThis as unknown as { restore: () => void }).restore());
    await closeWindow(app);
    // Das spätere Beenden ist ein gewöhnliches: gesichert, nichts installiert, kein Neustart.
    expect(await readFile(path.join(vault, 'Notiz.md'), 'utf8')).toBe(
      'Anfang noch nicht gesichert',
    );
    expect(await readdir(folder)).toEqual(['Mycel.AppImage']);
    expect(await digest(appImage)).toBe(await digest(packages!.current));
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(await isRunning(profile)).toBe(false);
  } finally {
    await cleanUp();
  }
});

test('eine volle Platte lässt die alte Version unberührt', async () => {
  test.skip(!smallDisk, 'Braucht ein kleines Dateisystem in MYCEL_UPDATE_SMALL_DISK.');
  await mkdir(smallDisk!, { recursive: true });
  const { folder, appImage, launch, cleanUp } = await prepare(smallDisk);
  const filler = path.join(smallDisk!, 'fuellung');
  try {
    const app = await launch();
    await serveRelease(app);
    const settings = await findUpdate(await app.firstWindow());
    const download = settings.getByRole('button', { name: /^Herunterladen/ });
    const message = 'Für das Update fehlt Speicherplatz';

    // Schon vor dem Download zu wenig Platz.
    await writeFile(filler, Buffer.alloc(100 * 1024 * 1024));
    await download.click();
    await expect(settings).toContainText(message);
    await rm(filler);

    // Die Platte läuft erst während des Downloads voll.
    await holdDownload(app, 20 * 1024 * 1024);
    await download.click();
    await expect(settings.getByRole('progressbar')).toBeVisible();
    await expect(settings).not.toContainText(message);
    await writeFile(filler, Buffer.alloc(400 * 1024 * 1024)).catch(() => undefined);
    await holdDownload(app, null);
    await expect(settings).toContainText(message);
    expect(await readdir(folder)).toEqual(['Mycel.AppImage']);
    await closeWindow(app);
    expect(await digest(appImage)).toBe(await digest(packages!.current));
  } finally {
    await rm(filler, { force: true });
    await cleanUp();
  }
});
