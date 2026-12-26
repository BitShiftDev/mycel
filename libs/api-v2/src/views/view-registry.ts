import { t } from '@mycel/i18n';
import { Emitter, type Unsubscribe } from '@mycel/core';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import type { ViewFactory } from './view';

/**
 * Welche View-Typen es gibt und welche Dateiendungen sie öffnen (Bauplan 6.2, Stufe 1:
 * `registerView`, dazu `registerExtensions`). Eigene Funktionen und Plugins tragen sich gleich ein.
 */
export class ViewRegistry {
  private readonly factories = new Map<string, ViewFactory>();
  private readonly extensions = new Map<string, string>();
  private readonly changes = new Emitter<string>();
  private readonly extensionChanges = new Emitter<void>();

  /**
   * Meldet einen View-Typ an; `dispose()` meldet ihn ab.
   *
   * Mit `silent` öffnen Tabs, die schon auf den Typ warten, erst nach {@link announce}. Neue Tabs
   * bekommen die View sofort.
   */
  register(type: string, factory: ViewFactory, silent = false): Disposable {
    if (this.factories.has(type)) throw new Error(t('errors.viewTypeExists', { type }));
    this.factories.set(type, factory);
    if (!silent) this.changes.emit(type);
    return toDisposable(() => {
      if (this.factories.get(type) !== factory) return;
      this.factories.delete(type);
      this.changes.emit(type);
    });
  }

  /** Meldet einen still angemeldeten Typ nach; ist er wieder abgemeldet, passiert nichts. */
  announce(type: string): void {
    if (this.factories.has(type)) this.changes.emit(type);
  }

  get(type: string): ViewFactory | null {
    return this.factories.get(type) ?? null;
  }

  /** Alle angemeldeten View-Typen in Anmeldereihenfolge. */
  types(): string[] {
    return [...this.factories.keys()];
  }

  /** Alle Paare aus Dateiendung und View-Typ. */
  extensionEntries(): [string, string][] {
    return [...this.extensions];
  }

  /** Ordnet Dateiendungen (ohne Punkt) einem View-Typ zu. */
  registerExtensions(extensions: readonly string[], type: string): Disposable {
    const taken = extensions.filter((extension) => this.extensions.has(extension.toLowerCase()));
    if (taken.length > 0)
      throw new Error(t('errors.extensionsTaken', { extensions: taken.join(', ') }));
    const keys = extensions.map((extension) => extension.toLowerCase());
    for (const key of keys) this.extensions.set(key, type);
    this.extensionChanges.emit();
    return toDisposable(() => {
      let changed = false;
      for (const key of keys) {
        if (this.extensions.get(key) !== type) continue;
        this.extensions.delete(key);
        changed = true;
      }
      if (changed) this.extensionChanges.emit();
    });
  }

  /** Löst Endungen von ihrem View-Typ, etwa damit ein Plugin sie übernehmen kann. */
  unregisterExtensions(extensions: readonly string[]): void {
    let changed = false;
    for (const extension of extensions) {
      if (this.extensions.delete(extension.toLowerCase())) changed = true;
    }
    if (changed) this.extensionChanges.emit();
  }

  /** View-Typ für eine Endung, ohne Rücksicht auf Groß- und Kleinschreibung. */
  typeForExtension(extension: string): string | null {
    return this.extensions.get(extension.toLowerCase()) ?? null;
  }

  /**
   * Meldet, dass Endungen hinzugekommen oder weggefallen sind, etwa weil ein Plugin geladen
   * wurde; der Dateibaum zeigt dann andere Dateien.
   */
  onExtensionsChange(listener: () => void): Unsubscribe {
    return this.extensionChanges.on(listener);
  }

  /** Meldet den Typ, der hinzugekommen oder weggefallen ist. */
  onChange(listener: (type: string) => void): Unsubscribe {
    return this.changes.on(listener);
  }
}
