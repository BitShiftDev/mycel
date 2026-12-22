// Bündelt den Electron-Main-Prozess mit esbuild nach dist/desktop-main/main.cjs.
// Aufruf: node tools/build-main.mjs [--watch]
import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** @type {esbuild.BuildOptions} */
const options = {
  absWorkingDir: root,
  entryPoints: ['apps/desktop-main/src/main.ts'],
  outfile: 'dist/desktop-main/main.cjs',
  tsconfig: 'apps/desktop-main/tsconfig.json',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: true,
  // Native Module lädt Electron zur Laufzeit aus node_modules; esbuild kann sie nicht bündeln.
  external: ['electron', '@parcel/watcher'],
  logLevel: 'info',
};

/**
 * Tauscht die eingebauten Update-Schlüssel gegen Testschlüssel. Das geht nur beim Bauen und nur aus
 * einem Skript (`tools/update-test/run.mjs`), damit weder eine Umgebungsvariable noch `npm run
 * package` ein Paket mit fremden Schlüsseln ergibt.
 *
 * @param {string} keysFile
 * @returns {esbuild.Plugin}
 */
function replaceUpdateKeys(keysFile) {
  return {
    name: 'update-test-keys',
    setup(build) {
      build.onResolve({ filter: /\/update-keys\.json$/ }, () => ({ path: keysFile }));
    },
  };
}

/**
 * Das Fensterbild (Bauplan 9.1, Punkt 5) liegt neben `main.cjs`, damit es im Paket und im
 * Entwicklungsmodus unter demselben Pfad steht (`iconPath` in `main.ts`).
 */
function copyWindowIcon(outDir) {
  // Pfad statt `file://`-URL: Unter Windows beginnt `root` mit einem Laufwerksbuchstaben.
  mkdirSync(outDir, { recursive: true });
  copyFileSync(`${root}build/icon.png`, join(outDir, 'icon.png'));
}

/** @param {{ watch?: boolean, outDir?: string, updateKeysFile?: string }} [opts] */
export async function buildMain({
  watch = false,
  outDir = `${root}dist/desktop-main`,
  updateKeysFile,
} = {}) {
  copyWindowIcon(outDir);
  if (!watch) {
    await esbuild.build({
      ...options,
      outfile: join(outDir, 'main.cjs'),
      plugins: updateKeysFile ? [replaceUpdateKeys(updateKeysFile)] : [],
    });
    return;
  }
  const context = await esbuild.context(options);
  await context.watch();
  return context;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildMain({ watch: process.argv.includes('--watch') });
}
