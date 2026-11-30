import { defineConfig } from '@playwright/test';

/**
 * End-to-End-Tests der Desktop-App (Bauplan 10): Playwright startet Electron mit dem letzten Build
 * aus `dist/`. Läuft nicht in `npm test`, sondern bei Bedarf über `npm run test:e2e`.
 * Browser-Downloads (`npx playwright install`) sind dafür nicht nötig.
 */
export default defineConfig({
  testDir: './apps/desktop-e2e/src',
  testMatch: '**/*.e2e.ts',
  // Ein Electron-Prozess zur Zeit: die App hält eine Single-Instance-Sperre.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  timeout: 60_000,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
