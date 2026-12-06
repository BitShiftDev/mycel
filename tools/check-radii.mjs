// Prüft die Radien aus Bauplan 9.1, Punkt 2: Ecken laufen über die Rollen `--radius-s/m/l/xl`
// (roles.css), nie über feste Längen, damit Themes sie ändern können. Erlaubt bleiben Formen, die
// keine Größe sind: `0`, `50%`, Pillen (`999px`) und Haarlinien bis 2 px (Ziehgriffe, Pfeilspitzen).
// Aufruf: node tools/check-radii.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

const SCAN_ROOTS = ['apps/desktop-renderer/src', 'libs'];
const EXTENSIONS = ['.css', '.ts', '.html'];
/** Größte feste Länge, die als Form durchgeht. */
const MAX_HAIRLINE_PX = 2;
const PILL_PX = 999;

const DECLARATION = /(?<![\w-])(border(?:-[a-z]+)*-radius)\s*:\s*([^;}\n]+)/g;
const LENGTH = /(?<![\w.#-])(\d+(?:\.\d+)?)(px|rem|em|pt|cm|mm|in|vw|vh|ch|ex)\b/g;

/**
 * @typedef {{ file: string, line: number, message: string }} RadiusProblem
 */

/** Ersetzt Kommentare durch Leerzeichen, damit Zeilennummern stimmen. @param {string} source */
function stripComments(source) {
  const blank = (/** @type {string} */ text) => text.replace(/[^\n]/g, ' ');
  return source.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/<!--[\s\S]*?-->/g, blank);
}

/**
 * Findet feste Radien in einer Datei.
 * @param {string} file Pfad relativ zum Projektstamm, mit `/`
 * @param {string} source
 * @returns {RadiusProblem[]}
 */
export function findRadiusProblems(file, source) {
  const clean = stripComments(source);
  /** @type {RadiusProblem[]} */
  const problems = [];
  for (const declaration of clean.matchAll(DECLARATION)) {
    // Was in `var(...)` steht, ist die Rolle oder ihr Rückfall.
    const value = (declaration[2] ?? '').replace(/var\([^)]*\)/g, ' ');
    for (const length of value.matchAll(LENGTH)) {
      const amount = Number(length[1]);
      const unit = length[2];
      if (unit === 'px' && (amount <= MAX_HAIRLINE_PX || amount >= PILL_PX)) continue;
      const index = /** @type {number} */ (declaration.index);
      problems.push({
        file,
        line: clean.slice(0, index).split('\n').length,
        message: `fester Radius "${length[0]}" in ${declaration[1]}; --radius-s/m/l/xl verwenden`,
      });
    }
  }
  return problems;
}

/** @param {string} dir @returns {string[]} */
function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    if (entry.name.endsWith('.spec.ts')) return [];
    return EXTENSIONS.some((ext) => entry.name.endsWith(ext)) ? [path] : [];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = SCAN_ROOTS.flatMap((dir) => sourceFiles(join(root, dir)));
  const problems = files.flatMap((path) => {
    const file = relative(root, path).split('\\').join('/');
    return findRadiusProblems(file, readFileSync(path, 'utf8'));
  });
  if (problems.length > 0) {
    console.error(
      `Feste Radien gefunden (Bauplan 9.1, Punkt 2):\n${problems
        .map((p) => `  ${p.file}:${p.line}: ${p.message}`)
        .join('\n')}`,
    );
    process.exit(1);
  }
  console.log(`Radien über Rollen (${files.length} Dateien geprüft).`);
}
