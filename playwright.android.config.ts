import { defineConfig, devices } from '@playwright/test';

/** Die Android-App im Format eines Handys, ohne Android. Aufruf: npm run test:android:e2e */
export default defineConfig({
  testDir: 'apps/android/e2e',
  testMatch: '**/*.e2e.ts',
  outputDir: 'test-results/android',
  fullyParallel: true,
  workers: 3,
  timeout: 20_000,
  use: {
    actionTimeout: 5_000,
    // 360 px ist die schmalste verbreitete Breite, auch auf großen Samsung-Handys.
    ...devices['Pixel 7'],
    viewport: { width: 360, height: 740 },
    launchOptions: process.env['MYCEL_CHROMIUM']
      ? { executablePath: process.env['MYCEL_CHROMIUM'] }
      : {},
  },
});
