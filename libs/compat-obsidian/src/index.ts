/**
 * @mycel/compat-obsidian: Kompatibilitätsschicht und Plugin-Loader (Bauplan 6).
 *
 * Gibt sich für Community-Plugins als Modul `obsidian` aus und bildet jeden Aufruf auf
 * `@mycel/api-v2` ab. Implementiert wird nur gegen öffentliche Quellen (`obsidian.d.ts`,
 * Entwicklerdoku, offene Plugin-Quelltexte); siehe CONTRIBUTING.md.
 */
export { evaluateCommonJs } from './loader/evaluate-common-js';
export {
  createPluginRequire,
  PluginModuleNotFoundError,
  type ModuleRequire,
  type PluginRequireOptions,
} from './loader/plugin-require';
