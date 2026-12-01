/**
 * @mycel/compat-obsidian: Kompatibilitätsschicht und Plugin-Loader (Bauplan 6).
 *
 * Gibt sich für Community-Plugins als Modul `obsidian` aus und bildet jeden Aufruf auf
 * `@mycel/api-v2` ab. Implementiert wird nur gegen öffentliche Quellen (`obsidian.d.ts`,
 * Entwicklerdoku, offene Plugin-Quelltexte); siehe CONTRIBUTING.md.
 */
export { App } from './api/app';
export { Commands } from './api/commands';
export { Component } from './api/component';
export { Events, type EventRef } from './api/events';
export {
  MarkdownPreviewRenderer,
  MarkdownRenderChild,
  MarkdownRenderer,
  type MarkdownPostProcessor,
  type MarkdownPostProcessorContext,
  type MarkdownSectionInformation,
} from './api/markdown';
export { NotSupportedError } from './api/not-supported';
export { Plugin, type Command, type PluginManifest } from './api/plugin';
export { COMPAT_API_VERSION, compareVersions, requireApiVersion } from './api/version';
export { installDomExtensions } from './dom/dom-extensions';
export { evaluateCommonJs } from './loader/evaluate-common-js';
export { PluginManifestError, parseEnabledPlugins, parseManifest } from './loader/manifest';
export {
  PluginLoadError,
  PluginLoader,
  type PluginLoadResult,
  type PluginLoaderOptions,
} from './loader/plugin-loader';
export {
  createPluginRequire,
  PluginModuleNotFoundError,
  type ModuleRequire,
  type PluginRequireOptions,
} from './loader/plugin-require';
export { createObsidianModule, type ObsidianModuleOptions } from './obsidian-module';
export { AbstractInputSuggest } from './ui/abstract-input-suggest';
export { PopoverSuggest } from './ui/popover-suggest';
export { FuzzySuggestModal, SuggestModal, type FuzzyMatch } from './ui/suggest-modal';
