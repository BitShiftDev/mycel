import { type Disposable, toDisposable } from '../lifecycle/disposable';

/** Ein eigenes Fenster geht auf oder zu; `id` ist die des Fensters im Layout. */
export interface PopoutEvent {
  readonly type: 'open' | 'close';
  readonly id: string;
  readonly window: Window;
}

/**
 * Die offenen eigenen Fenster (Bauplan 5, P1). Die Shell meldet jedes Fenster an, bevor sie etwas
 * hineinzeichnet; die Kompatibilitätsschicht rüstet dort die globalen Helfer nach und meldet
 * `window-open` an die Plugins (Bauplan 6.2, Stufe 1).
 */
export class Popouts {
  private readonly open = new Map<string, Window>();
  private readonly listeners = new Set<(event: PopoutEvent) => void>();

  /** Meldet ein Fenster an; `dispose()` meldet es wieder ab. */
  attach(id: string, window: Window): Disposable {
    this.open.set(id, window);
    this.emit({ type: 'open', id, window });
    return toDisposable(() => {
      if (this.open.get(id) !== window) return;
      this.open.delete(id);
      this.emit({ type: 'close', id, window });
    });
  }

  list(): ReadonlyMap<string, Window> {
    return new Map(this.open);
  }

  on(listener: (event: PopoutEvent) => void): Disposable {
    this.listeners.add(listener);
    return toDisposable(() => this.listeners.delete(listener));
  }

  private emit(event: PopoutEvent): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(event);
      } catch (error) {
        console.error('Fehler beim Melden eines eigenen Fensters:', error);
      }
    }
  }
}
