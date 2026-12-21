import { electronBridge } from '../api/electron-bridge';

export type ModuleRequire = (id: string) => unknown;

export interface PluginRequireOptions {
  /** Manifest-ID des Plugins, für Fehlermeldungen. */
  readonly pluginId: string;
  /** Das Kompatibilitätsmodul, das Plugins unter `obsidian` erhalten. */
  readonly obsidianModule: unknown;
  /**
   * Die eine geteilte Instanz je `@codemirror/*`- und `@lezer/*`-Paket. Plugins bündeln diese
   * Pakete nicht selbst; ein zweites Exemplar bricht ihre Editor-Erweiterungen (Bauplan 4.1, Regel 7).
   */
  readonly sharedModules: ReadonlyMap<string, unknown>;
  /** Electrons natives `require` für `electron` und Node-Module. */
  readonly nativeRequire: ModuleRequire;
}

export class PluginModuleNotFoundError extends Error {
  constructor(
    readonly pluginId: string,
    readonly moduleId: string,
    reason: string,
  ) {
    super(`Plugin "${pluginId}" verlangt Modul "${moduleId}": ${reason}`);
    this.name = 'PluginModuleNotFoundError';
  }
}

const SHARED_PREFIXES = ['@codemirror/', '@lezer/'];

/**
 * Eingebaute Node-Module, die Electron im Renderer bereitstellt. Die Liste steht hier fest, weil
 * die Schicht `node:module` nicht importieren darf (Bauplan 4.1, Regel 6).
 */
const NODE_BUILTINS = new Set([
  'assert',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'console',
  'constants',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'domain',
  'events',
  'fs',
  'http',
  'http2',
  'https',
  'inspector',
  'module',
  'net',
  'os',
  'path',
  'perf_hooks',
  'process',
  'punycode',
  'querystring',
  'readline',
  'repl',
  'stream',
  'string_decoder',
  'sys',
  'timers',
  'tls',
  'trace_events',
  'tty',
  'url',
  'util',
  'v8',
  'vm',
  'wasi',
  'worker_threads',
  'zlib',
]);

/**
 * Module, die nur Electron mitbringt: `original-fs` ist `fs` ohne Electrons Sonderbehandlung von
 * `.asar`-Archiven; Plugins wie Citations lesen damit Literaturdateien.
 */
const ELECTRON_MODULES = new Set(['electron', 'original-fs']);

function isNativeModule(id: string): boolean {
  if (ELECTRON_MODULES.has(id) || id.startsWith('node:')) return true;
  const [base = id] = id.split('/');
  return NODE_BUILTINS.has(base);
}

/**
 * Baut das `require`, das ein Plugin beim Ausführen seiner `main.js` bekommt (Bauplan 6.1, Schritt 3):
 * `obsidian` → Kompatibilitätsmodul, `@codemirror/*` und `@lezer/*` → geteilte Instanz,
 * `electron` und Node-Module → echte Module, alles andere → Fehler mit Klartext. `electron`
 * bekommt dazu `remote` (siehe {@link electronBridge}).
 */
export function createPluginRequire(options: PluginRequireOptions): ModuleRequire {
  const { pluginId, obsidianModule, sharedModules, nativeRequire } = options;

  return (id) => {
    if (id === 'obsidian') return obsidianModule;

    if (SHARED_PREFIXES.some((prefix) => id.startsWith(prefix))) {
      if (sharedModules.has(id)) return sharedModules.get(id);
      throw new PluginModuleNotFoundError(pluginId, id, 'Mycel stellt dieses Paket nicht bereit.');
    }

    if (id === 'electron') return electronBridge(nativeRequire(id));
    // Früher Teil von Electron, den Obsidian weiter mitliefert; hier dieselbe begrenzte Brücke.
    if (id === '@electron/remote') {
      const remote = (electronBridge(nativeRequire('electron')) as { remote?: unknown } | null)
        ?.remote;
      if (remote) return remote;
    }
    if (isNativeModule(id)) return nativeRequire(id);

    throw new PluginModuleNotFoundError(
      pluginId,
      id,
      'Plugins müssen solche Abhängigkeiten selbst in main.js bündeln.',
    );
  };
}
