// Prüft die Farbrollen aus Bauplan 7: Farbwerte stehen nur in den beiden Paletten und den mitgelieferten
// Farbthemes, alles andere färbt über Rollen. Außerhalb der Theme-Dateien sind Hex-Werte, Farbfunktionen wie `rgb()`, benannte
// Farben und Verweise auf die Basispalette verboten. `color-mix()` aus Rollen bleibt erlaubt.
// Aufruf: node tools/check-colors.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Basispalette: die Farbwerte der klassischen Oberfläche. */
export const PALETTE_FILE = 'apps/desktop-renderer/src/theme/palette.css';
/** Farbwerte der neuen Oberfläche, legt sich über die Basispalette. */
export const DESIGN_FILE = 'apps/desktop-renderer/src/theme/waldboden.css';
/** Mitgelieferte Farbthemes: Farbwerte als Daten, wie sie auch der Nutzer im Editor anlegt. */
export const PRESETS_FILE = 'libs/api-v2/src/appearance/preset-themes.ts';
/** Farben von draw.io: Sie gehören zum Dokument und gelten auf weißem Papier, nicht im Theme. */
export const DRAWIO_FILE = 'libs/api-v2/src/drawio/drawio-style.ts';
/** Darf die Basispalette verwenden, aber keine Farbwerte. */
export const ROLES_FILE = 'apps/desktop-renderer/src/theme/roles.css';

const SCAN_ROOTS = ['apps/desktop-renderer/src', 'libs'];
const EXTENSIONS = ['.css', '.ts', '.html', '.svg'];

const HEX = /(?<![\w&/-])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/i;
const COLOR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
/**
 * `rgb(var(--x))` und `rgba(var(--x), 0.1)`: Die Kanäle kommen aus einer Rolle, etwa dem
 * RGB-Tripel `--callout-color`, das Themes je Callout setzen. Das ist kein fester Farbwert.
 */
const ROLE_CHANNELS = /\brgba?\(\s*var\(\s*--[\w-]+\s*\)\s*(?:,\s*[\d.]+%?\s*)?\)/gi;
/** Verweis auf die Basispalette statt auf eine Rolle. */
const PALETTE_VAR =
  /var\(\s*--(?:color-base-\d+|mono-(?:0|100)|accent-[hsl]|color-accent(?:-[12])?|color-(?:red|orange|yellow|green|cyan|blue|purple|pink|gray)(?:-rgb)?)\b/;
/** Häufige benannte Farben; `transparent` und `currentColor` sind keine Farbwerte im Sinne der Regel. */
const NAMED_COLOR =
  /\b(?:white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|silver|gold|navy|teal|maroon|olive|lime|aqua|fuchsia|brown|beige|ivory|crimson|coral|salmon|tomato|indigo|violet|cyan|magenta|whitesmoke|lightgray|lightgrey|darkgray|darkgrey|dimgray)\b/i;
const COLOR_PROPERTY =
  /^(?:color|background(?:-color)?|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|caret-color|text-decoration(?:-color)?|accent-color|column-rule(?:-color)?|stop-color|flood-color|lighting-color)$/i;

/**
 * @typedef {{ file: string, line: number, message: string }} ColorProblem
 */

/** Ersetzt Kommentare durch Leerzeichen, damit Zeilennummern stimmen. @param {string} source */
function stripComments(source) {
  const blank = (/** @type {string} */ text) => text.replace(/[^\n]/g, ' ');
  return source.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/<!--[\s\S]*?-->/g, blank);
}

/** @param {string} source @param {number} index */
function lineAt(source, index) {
  return source.slice(0, index).split('\n').length;
}

/**
 * Teile des Quelltexts, in denen Farbwerte stehen könnten: in CSS die Werte von Deklarationen,
 * sonst Zeichenketten und Attributwerte (Inline-Styles, SVG-Attribute, Styles in Templates).
 * @param {string} file @param {string} source
 * @returns {{ index: number, property?: string, text: string }[]}
 */
function valueSpans(file, source) {
  if (file.endsWith('.css')) {
    return [...source.matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)].map((m) => ({
      index: /** @type {number} */ (m.index) + m[0].indexOf(m[2] ?? ''),
      property: m[1],
      text: m[2] ?? '',
    }));
  }
  const withoutLineComments = file.endsWith('.ts')
    ? source.replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length))
    : source;
  return [...withoutLineComments.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => ({
    index: /** @type {number} */ (m.index) + 1,
    text: m[2] ?? '',
  }));
}

/**
 * Findet Verstöße gegen die Farbrollen in einer Datei.
 * @param {string} file Pfad relativ zum Projektstamm, mit `/`
 * @param {string} source
 * @returns {ColorProblem[]}
 */
export function findColorProblems(file, source) {
  if ([PALETTE_FILE, DESIGN_FILE, PRESETS_FILE, DRAWIO_FILE].includes(file)) return [];
  const clean = stripComments(source);
  /** @type {ColorProblem[]} */
  const problems = [];
  const report = (/** @type {number} */ index, /** @type {string} */ message) =>
    problems.push({ file, line: lineAt(clean, index), message });

  for (const span of valueSpans(file, clean)) {
    const hex = HEX.exec(span.text);
    if (hex) report(span.index + hex.index, `Farbwert "${hex[0]}"; eine Farbrolle verwenden`);
    const fn = COLOR_FUNCTION.exec(span.text.replace(ROLE_CHANNELS, (m) => ' '.repeat(m.length)));
    if (fn) report(span.index + fn.index, `Farbfunktion "${fn[0]}…)"; eine Farbrolle verwenden`);
    if (span.property && COLOR_PROPERTY.test(span.property)) {
      const named = NAMED_COLOR.exec(span.text.replace(/var\([^)]*\)/g, ''));
      if (named) report(span.index, `benannte Farbe "${named[0]}"; eine Farbrolle verwenden`);
    }
  }
  if (file !== ROLES_FILE) {
    for (const match of clean.matchAll(new RegExp(PALETTE_VAR, 'g'))) {
      report(
        /** @type {number} */ (match.index),
        `Basispalette "${match[0].slice(4)}" direkt verwendet; eine Farbrolle verwenden`,
      );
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
    return findColorProblems(file, readFileSync(path, 'utf8'));
  });
  if (problems.length > 0) {
    console.error(
      `Feste Farben gefunden (Bauplan 7, „Farbrollen“):\n${problems
        .map((p) => `  ${p.file}:${p.line}: ${p.message}`)
        .join('\n')}`,
    );
    process.exit(1);
  }
  console.log(`Farbrollen eingehalten (${files.length} Dateien geprüft).`);
}
