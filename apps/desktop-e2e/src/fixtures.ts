import {
  _electron as electron,
  test as base,
  type ElectronApplication,
  type Locator,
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

/**
 * Startet die App mit dem Profil in `userDataDir`. Tests, die einen Neustart brauchen, rufen das
 * mehrmals mit demselben Ordner auf; sonst startet die Fixture `app` je Test ein frisches Profil.
 */
export async function launchMycel(
  userDataDir: string,
  env: Record<string, string> = {},
  executable: string | undefined = packagedApp,
): Promise<ElectronApplication> {
  if (!existsSync(executable ?? mainEntry)) {
    throw new Error(`${executable ?? mainEntry} fehlt. Vorher bauen oder paketieren.`);
  }
  const app = await electron.launch({
    ...(executable
      ? { executablePath: path.resolve(root, executable), args: [] }
      : { args: [root] }),
    cwd: root,
    // Ohne Suche nach neuen Versionen, auch im Paket: Tests fragen GitHub nicht an. Und auf Deutsch,
    // egal was in der Umgebung steht.
    env: {
      ...process.env,
      MYCEL_DEV_SERVER_URL: '',
      MYCEL_USER_DATA_DIR: userDataDir,
      MYCEL_UPDATE_CHECK: 'off',
      MYCEL_LANGUAGE: 'de',
      ...env,
    },
  });
  for (const page of app.windows()) await answerDesignOffer(page);
  app.on('window', (page) => void answerDesignOffer(page));
  return app;
}

/** Die einmalige Frage nach der neuen Oberfläche in bestehenden Vaults. */
export const designOffer = (page: Page): Locator =>
  page.locator('.notice', { hasText: 'Mycel hat eine neue Oberfläche' });

/**
 * Die Frage bleibt stehen und läge sonst über Knöpfen oben rechts. Playwright lehnt sie ab, sobald
 * sie da ist; die Tests laufen so in der klassischen Oberfläche. design.e2e.ts nimmt das zurück.
 */
async function answerDesignOffer(page: Page): Promise<void> {
  await page.addLocatorHandler(designOffer(page), (offer) =>
    offer.getByRole('button', { name: 'Nicht jetzt' }).click(),
  );
}

export const test = base.extend<AppFixtures>({
  app: async ({}, use) => {
    // Frisches Profil je Test: unabhängig von einer offenen Mycel-Instanz und vom echten Profil.
    const userDataDir = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-profile-'));
    const app = await launchMycel(userDataDir);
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
