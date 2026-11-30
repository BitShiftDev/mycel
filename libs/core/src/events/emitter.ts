/** Meldet einen Listener wieder ab; mehrfacher Aufruf ist harmlos. */
export type Unsubscribe = () => void;

/**
 * Kleiner, typisierter Ereignisverteiler für die Kern-Modelle.
 *
 * Der Kern kennt weder `Events` aus der Kompatibilitätsschicht noch `Disposable` aus API v2
 * (Schichtgrenzen, Bauplan 4.1, Regel 2); beide bauen darauf auf. Ein fehlerhafter Listener hält
 * die übrigen nicht auf, weil Plugins hier mithören und ein Plugin-Fehler den Vault nicht
 * blockieren darf.
 */
export class Emitter<E> {
  private listeners: ((event: E) => void)[] = [];

  constructor(private readonly onError: (error: unknown) => void = defaultErrorHandler) {}

  on(listener: (event: E) => void): Unsubscribe {
    this.listeners = [...this.listeners, listener];
    return () => {
      this.listeners = this.listeners.filter((existing) => existing !== listener);
    };
  }

  emit(event: E): void {
    // Kopie über die unveränderliche Liste: Ab- und Anmelden während des Verteilens ist sicher.
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        this.onError(error);
      }
    }
  }

  get listenerCount(): number {
    return this.listeners.length;
  }
}

function defaultErrorHandler(error: unknown): void {
  console.error('Fehler in einem Ereignis-Listener:', error);
}
