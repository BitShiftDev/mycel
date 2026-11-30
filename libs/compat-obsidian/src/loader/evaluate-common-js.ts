import type { ModuleRequire } from './plugin-require';

/**
 * Führt eine `main.js` als CommonJS-Modul aus (Bauplan 6.1, Schritt 2) und gibt
 * `module.exports` zurück. `sourceUrl` erscheint in Stacktraces und DevTools.
 */
export function evaluateCommonJs(
  source: string,
  require: ModuleRequire,
  sourceUrl: string,
): unknown {
  const module: { exports: unknown } = { exports: {} };
  const factory = new Function(
    'module',
    'exports',
    'require',
    `${source}\n//# sourceURL=${sourceUrl}`,
  );
  factory(module, module.exports, require);
  return module.exports;
}
