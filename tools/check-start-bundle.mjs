// Prüft, wie viel JavaScript und CSS beim Start lädt, bevor die App steht. Das Limit `initial` in
// `angular.json` sieht nur `main.ts` mit den Texten davor; die App selbst lädt es als Chunk nach
// (`app/start-app.ts`), und dessen Umfang verteilt der Bundler auf mehrere Dateien.
// Aufruf nach dem Build: node tools/check-start-bundle.mjs
import { parse } from 'acorn';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Wie das frühere Limit für das Startbundle, dazu gut 170 kB für i18next, die Texte und das Handy. */
export const LIMIT_BYTES = 1_880_000;

const kilobytes = (/** @type {number} */ bytes) => `${Math.round(bytes / 1000)} kB`;

/** Dateien, die ein Chunk fest importiert, ohne `import()`. @param {string} source @returns {string[]} */
export function staticImports(source) {
  const { body } = parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  return body.flatMap((node) =>
    (node.type === 'ImportDeclaration' ||
      node.type === 'ExportNamedDeclaration' ||
      node.type === 'ExportAllDeclaration') &&
    typeof node.source?.value === 'string' &&
    node.source.value.startsWith('./')
      ? [node.source.value.slice(2)]
      : [],
  );
}

/**
 * Alle Dateien, die mit den Einstiegen zusammen laden.
 *
 * @param {readonly string[]} entries
 * @param {(file: string) => string} read
 * @returns {string[]}
 */
export function loadedWith(entries, read) {
  const found = new Set(entries);
  for (const file of found) {
    if (file.endsWith('.js')) for (const next of staticImports(read(file))) found.add(next);
  }
  return [...found];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = fileURLToPath(new URL('../dist/desktop-renderer/browser', import.meta.url));
  const files = readdirSync(folder);
  // Von den Sprachen lädt immer nur eine; Deutsch steht für alle.
  const entries = [/^main-.*\.js$/, /^styles-.*\.css$/, /^de-.*\.js$/, /^start-app-.*\.js$/].map(
    (pattern) => {
      const matches = files.filter((file) => pattern.test(file));
      if (matches.length !== 1) {
        throw new Error(`Genau eine Datei zu ${pattern} erwartet, gefunden: ${matches.length}.`);
      }
      return /** @type {string} */ (matches[0]);
    },
  );
  const total = loadedWith(entries, (file) => readFileSync(join(folder, file), 'utf8'))
    .map((file) => statSync(join(folder, file)).size)
    .reduce((sum, size) => sum + size, 0);
  if (total > LIMIT_BYTES) {
    console.error(
      `Beim Start laden ${kilobytes(total)}, erlaubt sind ${kilobytes(LIMIT_BYTES)}. ` +
        'Was nicht für das erste Bild nötig ist, per `import()` oder `@defer` nachladen.',
    );
    process.exit(1);
  }
  console.log(`Beim Start laden ${kilobytes(total)} von erlaubten ${kilobytes(LIMIT_BYTES)}.`);
}
