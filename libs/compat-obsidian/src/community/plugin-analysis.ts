import { t } from '@mycel/i18n';

/** Zugriff eines Plugins, den die statische Analyse in `main.js` erkennt (Bauplan 6.4). */
export type PluginCapability = 'process' | 'filesystem' | 'network' | 'electron' | 'dynamic-code';

/** Beschreibung für Nutzer, in der Reihenfolge der Gefährlichkeit. */
export const CAPABILITY_LABELS: Readonly<Record<PluginCapability, string>> = {
  process: t('communityPlugins.startsPrograms'),
  'dynamic-code': t('communityPlugins.runsDynamicCode'),
  filesystem: t('communityPlugins.usesFiles'),
  network: t('communityPlugins.usesNetwork'),
  electron: t('communityPlugins.usesElectron'),
};

const CAPABILITY_ORDER = Object.keys(CAPABILITY_LABELS) as PluginCapability[];

const MODULE_CAPABILITIES: Readonly<Record<string, PluginCapability>> = {
  child_process: 'process',
  fs: 'filesystem',
  'fs/promises': 'filesystem',
  'original-fs': 'filesystem',
  http: 'network',
  https: 'network',
  http2: 'network',
  net: 'network',
  tls: 'network',
  dgram: 'network',
  electron: 'electron',
};

const REQUIRE_PATTERN = /\brequire\s*\(\s*(['"`])(?:node:)?([\w./-]+)\1\s*\)/g;

/**
 * Muster ohne `require`. Eigenschaftsnamen wie `requestUrl` überleben die Minifizierung
 * (Bauplan 10, Schritt 1), deshalb reicht ein Textvergleich.
 */
const SOURCE_PATTERNS: readonly (readonly [PluginCapability, RegExp])[] = [
  ['network', /\brequestUrl\b|\bfetch\s*\(|\bnew\s+(?:XMLHttpRequest|WebSocket|EventSource)\b/],
  ['dynamic-code', /\beval\s*\(|\bnew\s+Function\s*\(/],
];

/**
 * Durchsucht `main.js` nach Zugriffen, die Nutzer vor dem Aktivieren kennen sollten: andere
 * Programme starten, Dateisystem, Netzwerk, Code zur Laufzeit erzeugen (Bauplan 6.4).
 *
 * Das ist ein Hinweis, kein Beweis: Gebündelte Bibliotheken können Treffer liefern, die das Plugin
 * nie ausführt, und verschleierter Code entgeht dem Textvergleich. Zugriffe über die Plugin-API
 * (`app.vault`) zählen nicht; sie bleiben auf den Vault beschränkt.
 */
export function analyzePluginSource(source: string): PluginCapability[] {
  const found = new Set<PluginCapability>();
  for (const [, , moduleId = ''] of source.matchAll(REQUIRE_PATTERN)) {
    const capability = MODULE_CAPABILITIES[moduleId];
    if (capability) found.add(capability);
  }
  for (const [capability, pattern] of SOURCE_PATTERNS) {
    if (pattern.test(source)) found.add(capability);
  }
  return CAPABILITY_ORDER.filter((capability) => found.has(capability));
}
