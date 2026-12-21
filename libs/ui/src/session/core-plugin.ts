import { EnvironmentInjector, InjectionToken } from '@angular/core';
import type { DisposableGroup, Workbench, Workspace } from '@mycel/api-v2';
import type { MetadataCache, Vault, VaultInfo, VaultSearch } from '@mycel/core';

/** Was ein internes Plugin beim Laden bekommt. */
export interface CorePluginContext {
  /** Name und Ordner des Vaults auf der Festplatte. */
  readonly info: VaultInfo;
  readonly workbench: Workbench;
  readonly vault: Vault;
  /** Index über Links, Überschriften und Tags; füllt sich nach dem Öffnen im Hintergrund. */
  readonly metadataCache: MetadataCache;
  /** Volltextsuche im Index-Worker; `null`, wenn die App keine bereitstellt. */
  readonly search: VaultSearch | null;
  /** Für Views mit Angular-Inhalt. */
  readonly injector: EnvironmentInjector;
  /** Wird freigegeben, wenn der Vault geschlossen wird. */
  readonly disposables: DisposableGroup;
  /**
   * Der Nutzer hat den Vault eben über „Neuen Vault anlegen …“ geöffnet. Dann freut sich Myko im
   * leeren Tab, statt zu schlafen. Fehlt der Wert, gilt `false`.
   */
  readonly created?: boolean;
}

/**
 * Ein internes Plugin: eigene Funktionen wie der Dateibaum nutzen dieselben Erweiterungspunkte
 * wie Plugins von außen (Bauplan 1, Grundsatz 2).
 */
export interface CorePlugin {
  readonly id: string;
  /** Meldet Views, Befehle usw. an, bevor das Layout wiederhergestellt wird. */
  load(context: CorePluginContext): void;
  /** Nach dem Wiederherstellen, etwa um einen Tab in der Seitenleiste anzulegen. */
  onLayoutReady?(workspace: Workspace): Promise<void> | void;
  /**
   * Vor dem Schließen des Vaults, solange der Workspace noch besteht; in umgekehrter
   * Ladereihenfolge. Etwa für Community-Plugins, deren `onunload()` noch Tabs schließt.
   */
  onClose?(): Promise<void> | void;
  /**
   * Vor dem Beenden der App, nach dem Speichern der Editoren und vor {@link onClose}; nicht beim
   * Wechsel des Vaults. Für das Ereignis `quit` der Community-Plugins.
   */
  onQuit?(): Promise<void> | void;
}

/** Die internen Plugins der App, in Ladereihenfolge. */
export const CORE_PLUGINS = new InjectionToken<readonly CorePlugin[]>('CORE_PLUGINS', {
  factory: () => [],
});
