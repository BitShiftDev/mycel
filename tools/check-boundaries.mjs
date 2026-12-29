// Prüft die Schichtgrenzen aus Bauplan 4 und 4.1: welche Bibliothek was importieren darf.
// Aufruf: node tools/check-boundaries.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * deps: erlaubte @mycel/*-Bibliotheken.
 * angular/electron/node: ob @angular/*, electron und Node-Builtins importiert werden dürfen.
 */
const rules = {
  'libs/i18n': { deps: [], angular: false, electron: false, node: false },
  'libs/core': { deps: ['i18n'], angular: false, electron: false, node: false },
  'libs/host': { deps: ['i18n', 'core'], angular: false, electron: false, node: true },
  'libs/markdown': { deps: ['i18n', 'core'], angular: false, electron: false, node: false },
  'libs/api-v2': {
    deps: ['i18n', 'core', 'markdown'],
    angular: false,
    electron: false,
    node: false,
  },
  'libs/compat-obsidian': {
    deps: ['i18n', 'api-v2'],
    angular: false,
    electron: false,
    node: false,
  },
  'libs/worker': {
    deps: ['i18n', 'core', 'markdown'],
    angular: false,
    electron: false,
    node: true,
  },
  'libs/icons': { deps: [], angular: false, electron: false, node: false },
  'libs/ui': {
    deps: ['i18n', 'core', 'api-v2', 'icons'],
    angular: true,
    electron: false,
    node: false,
  },
  'apps/desktop-main': {
    deps: ['i18n', 'core', 'host'],
    angular: false,
    electron: true,
    node: true,
  },
  'apps/android': {
    deps: ['i18n', 'core', 'host'],
    angular: false,
    electron: false,
    node: true,
  },
};

const nodeBuiltins = new Set(builtinModules);
const importPattern =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

/** @param {string} dir @returns {string[]} */
function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

/** @param {string} id @param {(typeof rules)[keyof typeof rules]} rule @param {string} file @param {string} project */
function violation(id, rule, file, project) {
  if (id.startsWith('.')) {
    const target = resolve(dirname(file), id);
    return relative(join(root, project), target).startsWith('..')
      ? 'relativer Import über die Bibliotheksgrenze, @mycel/* verwenden'
      : null;
  }
  if (id.startsWith('@mycel/')) {
    const lib = id.slice('@mycel/'.length).split('/')[0];
    return rule.deps.includes(lib) ? null : `darf @mycel/${lib} nicht importieren`;
  }
  if (id.startsWith('@angular/')) return rule.angular ? null : 'darf kein Angular importieren';
  if (id === 'electron') return rule.electron ? null : 'darf electron nicht importieren';
  if (id.startsWith('node:') || nodeBuiltins.has(id.split('/')[0])) {
    return rule.node ? null : 'darf keine Node-Module importieren';
  }
  return null;
}

const problems = [];
for (const [project, rule] of Object.entries(rules)) {
  for (const file of sourceFiles(join(root, project, 'src'))) {
    if (file.endsWith('.spec.ts')) continue;
    const source = readFileSync(file, 'utf8');
    for (const [, id] of source.matchAll(importPattern)) {
      const reason = violation(id, rule, file, project);
      if (reason) problems.push(`${relative(root, file)}: "${id}" – ${project} ${reason}`);
    }
  }
}

if (problems.length > 0) {
  console.error(`Schichtgrenzen verletzt:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`Schichtgrenzen eingehalten (${Object.keys(rules).length} Projekte geprüft).`);
