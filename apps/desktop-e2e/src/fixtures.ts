import {
  _electron as electron,
  test as base,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(__dirname, '../../..');
const mainEntry = path.join(root, 'dist/desktop-main/main.cjs');
/** Programm aus einem Paket (`npm run package`) statt des Builds mit dem Electron des Projekts. */
const packagedApp = process.env['MYCEL_APP_EXECUTABLE'];

interface AppFixtures {
  /** Die gestartete Electron-App, nach jedem Test beendet. */
  app: ElectronApplication;
  /** Das erste Fenster der App. */
  window: Page;
  /** Fehler aus der Konsole des Renderers. */
  consoleErrors: string[];
}

export const test = base.extend<AppFixtures>({
  app: async ({}, use) => {
    if (!existsSync(packagedApp ?? mainEntry)) {
      throw new Error(`${packagedApp ?? mainEntry} fehlt. Vorher bauen oder paketieren.`);
    }
    // Frisches Profil je Test: unabhängig von einer offenen Mycel-Instanz und vom echten Profil.
    const userDataDir = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-profile-'));
    const app = await electron.launch({
      ...(packagedApp
        ? { executablePath: path.resolve(root, packagedApp), args: [] }
        : { args: [root] }),
      cwd: root,
      env: { ...process.env, MYCEL_DEV_SERVER_URL: '', MYCEL_USER_DATA_DIR: userDataDir },
    });
    try {
      await use(app);
    } finally {
      await app.close();
      await rm(userDataDir, { recursive: true, force: true });
    }
  },
  consoleErrors: async ({}, use) => {
    await use([]);
  },
  window: async ({ app, consoleErrors }, use) => {
    const window = await app.firstWindow();
    window.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    window.on('pageerror', (error) => consoleErrors.push(error.message));
    await window.waitForLoadState('domcontentloaded');
    await use(window);
  },
});

export { expect } from '@playwright/test';
