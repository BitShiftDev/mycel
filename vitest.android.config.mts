import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vitest/config';
import base from './vitest.config.mts';

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const host = at('./libs/host/src/');
const android = at('./apps/android/src/');

/** Ersatz für Node wie in `tools/android/bundle-host.mjs`. */
const replacements: Readonly<Record<string, string>> = {
  'node:child_process': `${android}node/child-process.ts`,
  'node:crypto': `${android}node/crypto.ts`,
  'node:fs/promises': `${android}node/fs-promises.ts`,
  'node:os': `${android}node/os.ts`,
  'node:path': 'path-browserify',
};

/**
 * Lässt die Tests von `libs/host` gegen die Dateibefehle der Android-App laufen: Der geprüfte Code
 * bekommt den Ersatz für Node, die Tests selbst sehen mit dem echten Node nach.
 */
const replaceNode: Plugin = {
  name: 'mycel-android-node',
  enforce: 'pre',
  // Im Quelltext statt beim Auflösen: Eingebaute Module von Node fragt Vitest nie bei Plugins an.
  transform(code, id) {
    const isCode =
      (id.startsWith(host) || id.startsWith(android)) && !/\.spec\.ts$|\/testing\//.test(id);
    if (!isCode) return null;
    return code.replace(/(from ')(node:[a-z_/]+)'/g, (match, start: string, name: string) =>
      replacements[name] ? `${start}${replacements[name]}'` : match,
    );
  },
};

export default defineConfig({
  resolve: base.resolve,
  plugins: [replaceNode],
  test: {
    include: [
      'apps/android/src/**/*.spec.ts',
      'libs/host/src/vault/{fs-vault-adapter,atomic-write,vault-ipc,recent-vaults}.spec.ts',
      'libs/host/src/sync/git-{sync,sync-safety,info,setup}.spec.ts',
    ],
    environment: 'node',
    setupFiles: ['tools/testing/load-german.ts', 'apps/android/test/connect.ts'],
  },
});
