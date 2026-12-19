// Lasttest mit einigen Tausend Notizen (Bauplan 10, Schritt 5): erzeugt einen Vault im Temp-Ordner,
// startet die gebaute App, misst Start, Tippen, Suche, Bases, Graph und Speicher und schreibt
// Bericht und Rohdaten nach `.cache/load/`.
//
// Aufruf: npm run load -- [--notes 10000] [--seed 1] [--out .cache/load] [--timeout 120000]
//                         [--search-runs 3] [--headless] [--strict]
//         node tools/load/run.mjs --generate <ordner> [--notes 10000] [--seed 1]
//
// --strict beendet den Lauf mit Fehlercode, wenn ein Budget gerissen, eine Messung ausgefallen oder
// ein Suchergebnis falsch ist. Ohne den Schalter steht das Urteil nur im Bericht: Zeiten hängen am
// Rechner, und ein Lauf im CI wäre ohne festen Runner nicht vergleichbar.
//
// --generate schreibt nur den Vault (zum Ausprobieren von Hand) und startet nichts.
import { existsSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { makeTempDir, removeTempDir } from '../smoke/cleanup.mjs';
import { measureVault } from './measure.mjs';
import { buildRows, renderJson, renderMarkdown, summarize } from './report.mjs';
import { planVault, writeVault } from './vault.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

/**
 * @param {string | undefined} text @param {string} name @param {number} fallback
 */
function positiveInteger(text, name, fallback) {
  if (text === undefined) return fallback;
  const value = Number.parseInt(text, 10);
  if (!(value > 0)) throw new Error(`${name} braucht eine positive Zahl.`);
  return value;
}

async function main() {
  const { values } = parseArgs({
    options: {
      notes: { type: 'string' },
      seed: { type: 'string' },
      out: { type: 'string', default: '.cache/load' },
      timeout: { type: 'string' },
      'search-runs': { type: 'string' },
      generate: { type: 'string' },
      headless: { type: 'boolean', default: false },
      strict: { type: 'boolean', default: false },
    },
  });
  const notes = positiveInteger(values.notes, '--notes', 10_000);
  const seed = positiveInteger(values.seed, '--seed', 1);
  const timeoutMs = positiveInteger(values.timeout, '--timeout', 120_000);
  const searchRuns = positiveInteger(values['search-runs'], '--search-runs', 3);

  console.log(`Erzeuge ${notes.toLocaleString('de')} Notizen (Startwert ${seed}) …`);
  const generated = Date.now();
  const vault = planVault({ notes, seed });
  const { summary } = vault;
  console.log(
    `  ${summary.files} Dateien in ${summary.folders} Ordnern, ` +
      `${(summary.bytes / 1024 / 1024).toFixed(1)} MB, ${summary.links} Links ` +
      `(${Date.now() - generated} ms).`,
  );

  if (values.generate !== undefined) {
    const target = path.resolve(values.generate);
    if (existsSync(target) && (await readdir(target)).length > 0) {
      throw new Error(
        `${values.generate} ist nicht leer; ein vorhandener Ordner bleibt unberührt.`,
      );
    }
    await writeVault(target, vault);
    console.log(`Vault geschrieben: ${target}`);
    return;
  }

  if (!existsSync(path.join(root, 'dist/desktop-main/main.cjs'))) {
    throw new Error('dist/desktop-main/main.cjs fehlt. Vorher `npm run build` ausführen.');
  }
  const vaultRoot = await makeTempDir('mycel-load-vault-');
  try {
    await writeVault(vaultRoot, vault);
    console.log('Messe …');
    const electronArgs = values.headless
      ? ['--ozone-platform=headless', '--ozone-override-screen-size=1600,1000']
      : [];
    const result = await measureVault(
      vaultRoot,
      { probes: vault.probes, notes },
      { root, timeoutMs, electronArgs, searchRuns, log: (line) => console.log(line) },
    );

    const meta = { date: new Date().toISOString().slice(0, 10), notes, seed, vault: summary };
    const outDir = path.resolve(root, values.out);
    await mkdir(outDir, { recursive: true });
    await writeFile(path.join(outDir, 'report.md'), renderMarkdown(result, meta));
    await writeFile(path.join(outDir, 'report.json'), renderJson(result, meta));

    const verdict = summarize(buildRows(result));
    console.log(
      verdict.passed
        ? `Fertig: alle ${verdict.budgeted} Budgets eingehalten.`
        : `Fertig: ${verdict.over} Budgets gerissen, ${verdict.missing} nicht gemessen, ` +
            `${verdict.wrong} falsche Suchergebnisse (von ${verdict.budgeted} Budgets).`,
    );
    console.log(`Bericht: ${path.relative(root, path.join(outDir, 'report.md'))}`);
    if (values.strict && !verdict.passed) process.exitCode = 1;
  } finally {
    await removeTempDir(vaultRoot);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
