// Ordnet die Node- und Electron-Module, die Plugins anfordern, den Stufen der Node-Shim-Schicht zu
// (Plan „Umstieg auf Tauri 2“, Abschnitt 3.2). Mit Tauri läuft kein Node mehr; jede Stufe ist ein
// Stück Shim, das Mycel dann selbst liefern muss. Dieser Bericht sagt, welche Stufen sich lohnen.

/**
 * Stufen in der Reihenfolge, in der sie gebaut werden. `none` heißt: kein Node nötig.
 * `open` sind Module, die der Plan nicht einordnet; `unsupported` solche, die bewusst fehlen.
 */
export const TIERS = /** @type {const} */ ([
  ['none', 'A', 'nur die Plugin-API von `obsidian`'],
  ['pure', 'B', 'reines JavaScript (`path`, `util`, `events`, `buffer`, `crypto` …)'],
  ['fs', 'C: fs', 'Dateisystem über Rust (`fs`, `fs/promises`)'],
  ['electron', 'E', '`electron`, `@electron/remote` (Dialog, Shell, Zwischenablage, Fenster)'],
  ['process', 'D', '`child_process`'],
  ['net', 'C: Netz', '`http`, `https` über Rust'],
  ['open', 'offen', 'Node-Module, die der Plan nicht einordnet'],
  ['unsupported', 'nicht machbar', 'native Addons, Sockets, `worker_threads`, `vm` …'],
]);

/** @typedef {(typeof TIERS)[number][0]} Tier */

/** @type {Readonly<Record<string, Tier>>} */
const MODULE_TIERS = {
  path: 'pure',
  os: 'pure',
  url: 'pure',
  util: 'pure',
  events: 'pure',
  buffer: 'pure',
  stream: 'pure',
  string_decoder: 'pure',
  querystring: 'pure',
  assert: 'pure',
  timers: 'pure',
  process: 'pure',
  zlib: 'pure',
  crypto: 'pure',
  fs: 'fs',
  'fs/promises': 'fs',
  'original-fs': 'fs',
  electron: 'electron',
  '@electron/remote': 'electron',
  child_process: 'process',
  http: 'net',
  https: 'net',
  // Sockets und Verwandtes: laut Plan zunächst nicht, später vielleicht per Tokio.
  net: 'unsupported',
  tls: 'unsupported',
  dgram: 'unsupported',
  http2: 'unsupported',
  worker_threads: 'unsupported',
  cluster: 'unsupported',
  v8: 'unsupported',
  inspector: 'unsupported',
  vm: 'unsupported',
};

/**
 * Stufe eines `require`-Ziels. Native Addons (`*.node`) sind nicht machbar; alles Weitere, das
 * kein Node-Modul ist (gebündelte Pakete, `@codemirror/*`), braucht kein Node.
 * @param {string} id Modulname wie in `moduleCategory`: `electron`, `node:fs`, `@codemirror/view` …
 * @returns {Tier}
 */
export function tierOfModule(id) {
  if (id.endsWith('.node')) return 'unsupported';
  const base = id.replace(/^node:/, '');
  const tier = MODULE_TIERS[base] ?? MODULE_TIERS[base.split('/')[0] ?? ''];
  if (tier) return tier;
  // Alles, was `moduleCategory` mit `node:` markiert hat, ist ein Node-Modul ohne Zuordnung.
  return id.startsWith('node:') ? 'open' : 'none';
}

/**
 * Ob ein Pfad wie `fs.readFileSync` oder `electron.ipcRenderer.sendSync` synchron arbeitet und
 * damit den Sync-Kanal braucht (Plan 3.3).
 * @param {string} apiPath
 */
export function isSyncApi(apiPath) {
  const name = apiPath.split('.').at(-1) ?? '';
  return name.endsWith('Sync');
}

/**
 * Höchste Stufe, die ein Plugin braucht; die Reihenfolge ist die von {@link TIERS}.
 * @param {Iterable<string>} modules Modulnamen wie in `PluginUsage.modules`
 * @returns {Tier}
 */
export function requiredTier(modules) {
  let best = 0;
  for (const id of modules) {
    const index = TIERS.findIndex(([tier]) => tier === tierOfModule(id));
    if (index > best) best = index;
  }
  return /** @type {Tier} */ (TIERS[best][0]);
}
