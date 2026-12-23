import { t } from '@mycel/i18n';

/** Etwas, das sich wieder abmelden lässt: Befehl, Ribbon-Eintrag, Event-Listener … */
export interface Disposable {
  dispose(): void;
}

/** Macht aus einer Aufräumfunktion ein {@link Disposable}, das höchstens einmal läuft. */
export function toDisposable(cleanup: () => void): Disposable {
  let disposed = false;
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      cleanup();
    },
  };
}

/** Fehler beim Aufräumen; sammelt alle Ursachen, damit kein Fehler einen anderen verdeckt. */
export class DisposeError extends AggregateError {
  constructor(errors: unknown[]) {
    super(errors, t('errors.cleanupFailed', { count: errors.length }));
    this.name = 'DisposeError';
  }
}

/**
 * Sammelt Ressourcen und gibt sie gemeinsam frei, in umgekehrter Reihenfolge der Anmeldung.
 *
 * Grundlage dafür, dass beim Deaktivieren eines Plugins alles verschwindet, was es angemeldet
 * hat (Bauplan 6.1, Schritt 6). Ein fehlschlagender Schritt hält die übrigen nicht auf.
 */
export class DisposableGroup implements Disposable {
  private items: Disposable[] = [];
  private disposed = false;

  get isDisposed(): boolean {
    return this.disposed;
  }

  /**
   * Meldet eine Ressource an. Ist die Gruppe schon freigegeben, wird die Ressource sofort
   * freigegeben, statt still liegen zu bleiben.
   */
  add<T extends Disposable>(item: T): T;
  add(cleanup: () => void): Disposable;
  add(item: Disposable | (() => void)): Disposable {
    const disposable = typeof item === 'function' ? toDisposable(item) : item;
    if (this.disposed) {
      disposable.dispose();
    } else {
      this.items.push(disposable);
    }
    return disposable;
  }

  /** Gibt alle Ressourcen frei. Wirft danach einen {@link DisposeError}, falls Schritte scheiterten. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const items = this.items.reverse();
    this.items = [];

    const errors: unknown[] = [];
    for (const item of items) {
      try {
        item.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) throw new DisposeError(errors);
  }
}
