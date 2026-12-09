// Bündelt den Electron-Main-Prozess mit esbuild nach dist/desktop-main/main.cjs.
// Aufruf: node tools/build-main.mjs [--watch]
import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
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
 * Das Fensterbild (Bauplan 9.1, Punkt 5) liegt neben `main.cjs`, damit es im Paket und im
 * Entwicklungsmodus unter demselben Pfad steht (`iconPath` in `main.ts`).
 */
function copyWindowIcon() {
  // Pfad statt `file://`-URL: Unter Windows beginnt `root` mit einem Laufwerksbuchstaben.
  mkdirSync(`${root}dist/desktop-main`, { recursive: true });
  copyFileSync(`${root}build/icon.png`, `${root}dist/desktop-main/icon.png`);
}

/** @param {{ watch?: boolean }} [opts] */
export async function buildMain({ watch = false } = {}) {
  copyWindowIcon();
  if (!watch) {
    await esbuild.build(options);
    return;
  }
  const context = await esbuild.context(options);
  await context.watch();
  return context;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildMain({ watch: process.argv.includes('--watch') });
}
