// Erzeugt aus libs/icons/svg und icons.json das Modul, das die Icon-Registry füllt
// (Bauplan 8.1, Ablauf Schritt 5).
// Aufruf: node tools/icons/build-registry.mjs          schreibt die Datei
//         node tools/icons/build-registry.mjs --check  scheitert, wenn sie veraltet ist
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
export const ICONS_DIR = join(root, 'libs/icons');
export const OUTPUT_FILE = join(ICONS_DIR, 'src/icon-set.generated.ts');

/**
 * Baut den Quelltext des Moduls. Rein, damit der Test ohne Dateisystem auskommt.
 *
 * @param {Record<string, { aliases?: string[] }>} manifest Inhalt von icons.json
 * @param {Map<string, string>} svgs Name → SVG-Quelltext
 * @returns {string}
 */
export function buildRegistrySource(manifest, svgs) {
  const names = [...svgs.keys()].sort();
  for (const name of names) {
    if (!(name in manifest)) throw new Error(`Icon "${name}" fehlt in icons.json.`);
  }
  for (const name of Object.keys(manifest)) {
    if (!svgs.has(name)) throw new Error(`Zu "${name}" aus icons.json gibt es keine SVG-Datei.`);
  }

  const aliases = new Map();
  for (const name of names) {
    for (const alias of manifest[name].aliases ?? []) {
      if (svgs.has(alias) || aliases.has(alias)) throw new Error(`Alias "${alias}" ist doppelt.`);
      aliases.set(alias, name);
    }
  }

  // Das `<svg>`-Element ist bei allen Icons gleich (check_icons.py prüft die Attribute); es steht
  // deshalb nur einmal im Modul, die Einträge enthalten nur die Formen.
  let open = null;
  let openFrom = null;
  const shapes = new Map();
  for (const name of names) {
    const match = /^\s*(<svg\b[^>]*>)([\s\S]*)<\/svg>\s*$/.exec(svgs.get(name));
    if (!match) throw new Error(`Icon "${name}" ist kein einzelnes <svg>-Element.`);
    if (open === null) [open, openFrom] = [match[1], name];
    else if (match[1] !== open)
      throw new Error(`Icon "${name}" hat ein anderes <svg>-Element als "${openFrom}".`);
    shapes.set(name, packShapes(match[2].trim()));
  }

  const literal = (text) => {
    if (/['\\\n]/.test(text)) throw new Error(`Unerwartetes Zeichen in "${text.slice(0, 40)}…".`);
    return `'${text}'`;
  };
  const key = (name) => (/^[a-z][a-z0-9]*$/.test(name) ? name : literal(name));

  const lines = [
    '// Erzeugt von tools/icons/build-registry.mjs aus libs/icons/svg und icons.json.',
    '// Nicht von Hand bearbeiten: `npm run icons:build` schreibt die Datei neu.',
    '',
    '/** Gemeinsames `<svg>`-Element aller Icons. */',
    `export const ICON_SVG_OPEN =\n  ${literal(open ?? '')};`,
    '',
    '/** Name → Formen des eigenen Icon-Sets (Bauplan 8.1), mit `|` getrennt; `<path>` nur als Pfad. */',
    'export const ICON_SHAPES: Readonly<Record<string, string>> = {',
    ...names.map((name) => `  ${key(name)}:\n    ${literal(shapes.get(name))},`),
    '};',
    '',
    '/** Weitere Namen, unter denen Plugins dasselbe Icon anfragen (Alias → Name). */',
    'export const ICON_ALIASES: Readonly<Record<string, string>> = {',
    ...[...aliases.keys()]
      .sort()
      .map((alias) => `  ${key(alias)}: ${literal(aliases.get(alias))},`),
    '};',
    '',
  ];
  return lines.join('\n');
}

/**
 * Trennt die Formen mit `|` und lässt von einem `<path d="…"/>` nur den Pfad stehen: Das Icon-Set
 * lädt mit dem Start, und das ist fast jede Form.
 */
export function packShapes(shapes) {
  return shapes
    .replaceAll(/\/>\s*(?=<)/g, '/>|')
    .split('|')
    .map((shape) => /^<path d="([^"]*)"\/>$/.exec(shape)?.[1] ?? shape)
    .join('|');
}

/** Liest Manifest und SVG-Dateien von der Platte. */
export function readIconSet(dir = ICONS_DIR) {
  const manifest = JSON.parse(readFileSync(join(dir, 'icons.json'), 'utf8'));
  const svgs = new Map(
    readdirSync(join(dir, 'svg'))
      .filter((file) => file.endsWith('.svg'))
      .map((file) => [file.slice(0, -'.svg'.length), readFileSync(join(dir, 'svg', file), 'utf8')]),
  );
  return { manifest, svgs };
}

function main() {
  const { manifest, svgs } = readIconSet();
  const source = buildRegistrySource(manifest, svgs);
  const target = relative(root, OUTPUT_FILE);
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(OUTPUT_FILE, 'utf8');
    } catch {
      // fehlt: wie veraltet behandeln
    }
    if (current !== source) {
      console.error(`${target} ist veraltet; npm run icons:build ausführen.`);
      process.exit(1);
    }
    console.log(`${target} ist aktuell (${svgs.size} Icons).`);
    return;
  }
  writeFileSync(OUTPUT_FILE, source);
  console.log(`${target} geschrieben (${svgs.size} Icons).`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
