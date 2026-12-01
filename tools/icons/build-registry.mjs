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

  const literal = (text) => {
    if (/['\\\n]/.test(text)) throw new Error(`Unerwartetes Zeichen in "${text.slice(0, 40)}…".`);
    return `'${text}'`;
  };
  const key = (name) => (/^[a-z][a-z0-9]*$/.test(name) ? name : literal(name));

  const lines = [
    '// Erzeugt von tools/icons/build-registry.mjs aus libs/icons/svg und icons.json.',
    '// Nicht von Hand bearbeiten: `npm run icons:build` schreibt die Datei neu.',
    '',
    '/** Name → SVG-Quelltext des eigenen Icon-Sets (Bauplan 8.1). */',
    'export const ICON_SOURCES: Readonly<Record<string, string>> = {',
    ...names.map((name) => `  ${key(name)}:\n    ${literal(svgs.get(name).trim())},`),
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
