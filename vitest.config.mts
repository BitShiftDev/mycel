import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Unit-Tests der Kern-Bibliotheken, des Main-Prozesses und der Werkzeuge. Angular-Code (Renderer,
 * libs/ui) testet `ng test`.
 */
const libs = ['i18n', 'core', 'host', 'markdown', 'api-v2', 'compat-obsidian', 'worker', 'icons'];
/** Eigene Einstiege, die nicht Teil der Barrel-Datei sind: Name → Ordner. */
const subEntries = [
  ['api-v2/editor-tools', 'api-v2/src/editor-tools'],
  ['core/bases', 'core/src/bases'],
  ['core/calendar', 'core/src/calendar'],
  ['core/canvas', 'core/src/canvas'],
  ['core/merge', 'core/src/merge'],
  ['core/graph', 'core/src/graph'],
  ['core/lessons', 'core/src/lessons'],
  ['core/study', 'core/src/study'],
];

export default defineConfig({
  resolve: {
    // Untereinstiege zuerst: Der Alias `@mycel/core` träfe sonst auch `@mycel/core/bases`.
    alias: Object.fromEntries(
      [...subEntries, ...libs.map((name) => [name, `${name}/src`])].map(([name, folder]) => [
        `@mycel/${name}`,
        fileURLToPath(new URL(`./libs/${folder}/index.ts`, import.meta.url)),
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
    setupFiles: ['tools/testing/load-german.ts'],
  },
});
