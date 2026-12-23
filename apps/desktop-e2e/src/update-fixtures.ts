import type { ElectronApplication, Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { expect } from './fixtures';

/** Was `npm run test:update` für die Tests gebaut hat. */
interface UpdateTest {
  /** Paket der laufenden Version und der neueren. */
  readonly current: string;
  readonly next: string;
  /** Ordner mit der signierten Update-Datei. */
  readonly release: string;
  readonly version: string;
}

const setup = process.env['MYCEL_UPDATE_TEST'];
export const packages = setup ? (JSON.parse(setup) as UpdateTest) : null;

export async function digest(file: string): Promise<string> {
  const hash = createHash('sha512');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

interface TestGlobals {
  /** Bytes, nach denen der Download wartet; `null`, wenn er durchläuft. */
  holdAt: number | null;
}

/** Ersetzt GitHub durch die gebauten Dateien; der Test geht nicht ins Netz. */
export async function serveRelease(app: ElectronApplication): Promise<void> {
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
              prerelease: false,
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

export const holdDownload = (app: ElectronApplication, holdAt: number | null) =>
  app.evaluate((_electron, value) => {
    (globalThis as unknown as TestGlobals).holdAt = value;
  }, holdAt);

/** Öffnet „Über Mycel“ und sucht; danach steht der Knopf zum Herunterladen da. */
export async function findUpdate(window: Page) {
  const settings = await searchUpdate(window);
  await expect(settings.getByRole('button', { name: /^Herunterladen \(\d+ MB\)$/ })).toBeVisible();
  return settings;
}

/** Öffnet „Über Mycel“ und sucht. */
export async function searchUpdate(window: Page) {
  // Den ersten Start einer frisch installierten Version bremst unter Windows der Virenschutz.
  await expect(window.locator('.nav-files-container [data-path="Notiz.md"]')).toBeVisible({
    timeout: 60_000,
  });
  await window.keyboard.press('Control+Comma');
  const settings = window.locator('.modal.mod-settings');
  await settings.locator('.vertical-tab-nav-item', { hasText: 'Über Mycel' }).click();
  await settings.getByRole('button', { name: 'Jetzt suchen' }).click();
  return settings;
}

export async function typeInNote(window: Page, text: string): Promise<void> {
  await window.locator('.nav-files-container [data-path="Notiz.md"]').click();
  await window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content').click();
  await window.keyboard.press('Control+End');
  await window.keyboard.type(text);
}

export const exitOf = (app: ElectronApplication) =>
  new Promise<void>((resolve) => app.process().once('exit', () => resolve()));

/** Schließt das Fenster wie ein Klick auf das Kreuz und wartet auf das Ende des Prozesses. */
export async function closeWindow(app: ElectronApplication): Promise<void> {
  const exited = exitOf(app);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
  await exited;
}
