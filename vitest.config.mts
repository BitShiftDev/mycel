import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Unit-Tests der Kern-Bibliotheken, des Main-Prozesses und der Werkzeuge. Angular-Code (Renderer,
 * libs/ui) testet `ng test`.
 */
const libs = ['core', 'markdown', 'api-v2', 'compat-obsidian', 'worker', 'icons'];

export default defineConfig({
  resolve: {
    alias: Object.fromEntries(
      libs.map((name) => [
        `@mycel/${name}`,
        fileURLToPath(new URL(`./libs/${name}/src/index.ts`, import.meta.url)),
      ]),
    ),
  },
  test: {
    include: [
      ...libs.map((name) => `libs/${name}/src/**/*.spec.ts`),
      'apps/desktop-main/src/**/*.spec.ts',
      'tools/**/*.spec.mjs',
    ],
    environment: 'node',
  },
});
