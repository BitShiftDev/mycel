// Bündelt den Unterbau der Android-App: `libs/host` mit dem Ersatz für Node aus `apps/android/src`.
import * as esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const node = `${root}apps/android/src/node`;

/** @param {string} outfile */
export async function bundleHost(outfile) {
  await esbuild.build({
    absWorkingDir: root,
    entryPoints: ['apps/android/src/main.ts'],
    outfile,
    tsconfig: 'apps/android/tsconfig.json',
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'chrome111',
    minify: true,
    alias: {
      'node:child_process': `${node}/child-process.ts`,
      'node:crypto': `${node}/crypto.ts`,
      'node:fs': `${node}/fs.ts`,
      'node:fs/promises': `${node}/fs-promises.ts`,
      'node:os': `${node}/os.ts`,
      'node:path': 'path-browserify',
      '@parcel/watcher': `${node}/parcel-watcher.ts`,
    },
    inject: [`${node}/globals.ts`],
    // tweetnacl fragt sonst nach dem Zufall von Node; zum Prüfen braucht es keinen.
    external: ['crypto'],
    logLevel: 'warning',
  });
}
