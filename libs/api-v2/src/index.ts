/**
 * @mycel/api-v2: die eigene Plugin-API (Bauplan 1, Grundsatz 3).
 *
 * Eigene Funktionen (Dateibaum, Suche, Graph …) sind interne Plugins auf dieser API; die
 * Kompatibilitätsschicht bildet Obsidian-Aufrufe darauf ab. Ohne Angular, ohne Node.
 */
export {
  MemoryVaultAdapter,
  normalizePath,
  type VaultAdapter,
  type VaultEntryStat,
} from '@mycel/core';
export {
  CommandRegistry,
  DuplicateCommandError,
  type CommandDefinition,
} from './commands/command-registry';
export { IconRegistry, PLACEHOLDER_ICON } from './icons/icon-registry';
export {
  DisposableGroup,
  DisposeError,
  toDisposable,
  type Disposable,
} from './lifecycle/disposable';
export { ContributionList } from './workbench/contribution-list';
export {
  Workbench,
  type SettingTabContribution,
  type WorkbenchOptions,
} from './workbench/workbench';
