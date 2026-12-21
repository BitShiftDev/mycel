/**
 * Arbeit, auf die die App vor dem Beenden wartet (`Tasks` in `obsidian.d.ts`): Plugins bekommen
 * sie mit dem Ereignis `quit` und hängen Aufräumarbeiten an (Terminal beendet Prozesse, QuickAdd
 * und PDF++ geben Ressourcen frei). Ein fehlgeschlagener Schritt landet in der Konsole und hält die
 * übrigen nicht auf.
 */
export class Tasks {
  readonly #promises: Promise<unknown>[] = [];

  /** Startet `callback` sofort und wartet beim Beenden auf das Ergebnis. */
  add(callback: () => Promise<unknown>): void {
    this.addPromise(Promise.resolve().then(callback));
  }

  addPromise(promise: Promise<unknown>): void {
    this.#promises.push(
      Promise.resolve(promise).catch((error: unknown) =>
        console.error('Aufräumen eines Plugins vor dem Beenden fehlgeschlagen:', error),
      ),
    );
  }

  isEmpty(): boolean {
    return this.#promises.length === 0;
  }

  /** Erfüllt sich, wenn alle Aufgaben fertig sind, auch die gescheiterten. */
  promise(): Promise<unknown> {
    return Promise.all(this.#promises);
  }
}
