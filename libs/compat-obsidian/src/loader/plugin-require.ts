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

const NODE_BUILTINS = new Set([
  'assert',
  'buffer',
  'child_process',
  'crypto',
  'events',
  'fs',
  'http',
  'https',
  'net',
  'os',
  'path',
  'process',
  'querystring',
  'readline',
  'stream',
  'string_decoder',
  'timers',
  'url',
  'util',
  'worker_threads',
  'zlib',
]);

function isNativeModule(id: string): boolean {
  if (id === 'electron' || id.startsWith('node:')) return true;
  const [base = id] = id.split('/');
  return NODE_BUILTINS.has(base);
}

/**
 * Baut das `require`, das ein Plugin beim Ausführen seiner `main.js` bekommt (Bauplan 6.1, Schritt 3):
 * `obsidian` → Kompatibilitätsmodul, `@codemirror/*` und `@lezer/*` → geteilte Instanz,
 * `electron` und Node-Module → echte Module, alles andere → Fehler mit Klartext.
 */
export function createPluginRequire(options: PluginRequireOptions): ModuleRequire {
  const { pluginId, obsidianModule, sharedModules, nativeRequire } = options;

  return (id) => {
    if (id === 'obsidian') return obsidianModule;

    if (SHARED_PREFIXES.some((prefix) => id.startsWith(prefix))) {
      if (sharedModules.has(id)) return sharedModules.get(id);
      throw new PluginModuleNotFoundError(pluginId, id, 'Mycel stellt dieses Paket nicht bereit.');
    }

    if (isNativeModule(id)) return nativeRequire(id);

    throw new PluginModuleNotFoundError(
      pluginId,
      id,
      'Plugins müssen solche Abhängigkeiten selbst in main.js bündeln.',
    );
  };
}
