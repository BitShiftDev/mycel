import {
  _electron as electron,
  test as base,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../../..');
const mainEntry = path.join(root, 'dist/desktop-main/main.cjs');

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
    if (!existsSync(mainEntry)) {
      throw new Error(`${mainEntry} fehlt. Vorher \`npm run build\` ausführen.`);
    }
    const app = await electron.launch({
      args: [root],
      cwd: root,
      env: { ...process.env, MYCEL_DEV_SERVER_URL: '' },
    });
    await use(app);
    await app.close();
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
