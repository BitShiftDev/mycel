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

  /** Meldet einen View-Typ an; `dispose()` meldet ihn ab. */
  register(type: string, factory: ViewFactory): Disposable {
    if (this.factories.has(type)) throw new Error(`View-Typ "${type}" ist bereits registriert.`);
    this.factories.set(type, factory);
    this.changes.emit(type);
    return toDisposable(() => {
      if (this.factories.get(type) !== factory) return;
      this.factories.delete(type);
      this.changes.emit(type);
    });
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
    if (taken.length > 0) throw new Error(`Endung(en) ${taken.join(', ')} sind bereits vergeben.`);
    const keys = extensions.map((extension) => extension.toLowerCase());
    for (const key of keys) this.extensions.set(key, type);
    return toDisposable(() => {
      for (const key of keys) if (this.extensions.get(key) === type) this.extensions.delete(key);
    });
  }

  /** Löst Endungen von ihrem View-Typ, etwa damit ein Plugin sie übernehmen kann. */
  unregisterExtensions(extensions: readonly string[]): void {
    for (const extension of extensions) this.extensions.delete(extension.toLowerCase());
  }

  /** View-Typ für eine Endung, ohne Rücksicht auf Groß- und Kleinschreibung. */
  typeForExtension(extension: string): string | null {
    return this.extensions.get(extension.toLowerCase()) ?? null;
  }

  /** Meldet den Typ, der hinzugekommen oder weggefallen ist. */
  onChange(listener: (type: string) => void): Unsubscribe {
    return this.changes.on(listener);
  }
}
