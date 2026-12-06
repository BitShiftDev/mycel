// Erzeugt aus `build/icon.svg` die Dateien für das App-Icon (Bauplan 9.1, Punkt 5):
// `build/icon.png` (1024 px, Linux und electron-builder), `build/icon.ico` (Windows) und
// `build/icon.icns` (macOS). Die Ergebnisse sind eingecheckt; das Skript läuft nur, wenn sich das
// SVG ändert. Zum Rendern dient `rsvg-convert` (librsvg), das es in den Paketquellen der
// gängigen Linux-Distributionen gibt.
// Aufruf: npm run icons:app
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIcns, buildIco, REQUIRED_SIZES } from './app-icon-formats.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const SOURCE = join(root, 'build/icon.svg');

/** Rendert das SVG in eine Kantenlänge und gibt die PNG-Daten zurück. */
function render(size, directory) {
  const target = join(directory, `${size}.png`);
  try {
    execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), SOURCE, '-o', target]);
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      throw new Error('`rsvg-convert` fehlt. Unter Debian/Ubuntu: apt install librsvg2-bin.');
    }
    throw error;
  }
  return readFileSync(target);
}

const directory = mkdtempSync(join(tmpdir(), 'mycel-app-icon-'));
try {
  /** @type {Map<number, Buffer>} */
  const pngs = new Map(REQUIRED_SIZES.map((size) => [size, render(size, directory)]));
  writeFileSync(join(root, 'build/icon.png'), pngs.get(1024));
  writeFileSync(join(root, 'build/icon.ico'), buildIco(pngs));
  writeFileSync(join(root, 'build/icon.icns'), buildIcns(pngs));
  console.log('build/icon.png, build/icon.ico und build/icon.icns geschrieben.');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
