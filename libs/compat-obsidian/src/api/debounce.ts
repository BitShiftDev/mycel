/** Entprellte Funktion, wie in `obsidian.d.ts` als `Debouncer` deklariert. */
export interface Debouncer<T extends unknown[], V> {
  (...args: [...T]): this;
  cancel(): this;
  run(): V | void;
}

/**
 * Ruft `cb` erst nach `timeout` ms auf. Mit `resetTimer` verschiebt jeder weitere Aufruf den
 * Zeitpunkt; ohne bleibt der erste Zeitpunkt, und es zählen die letzten Argumente. `cb` läuft mit
 * dem `this` des letzten Aufrufs: Plugins legen die entprellte Funktion als Methode ab
 * (`this.save = debounce(this.saveNow, 500)`) und erwarten darin ihr Plugin.
 */
export function debounce<T extends unknown[], V>(
  cb: (...args: [...T]) => V,
  timeout = 0,
  resetTimer = false,
): Debouncer<T, V> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingArgs: [...T] | null = null;
  let pendingThis: unknown;

  const debounced = function (this: unknown, ...args: [...T]) {
    pendingArgs = args;
    pendingThis = this;
    if (timer !== null && resetTimer) {
      clearTimeout(timer);
      timer = null;
    }
    timer ??= setTimeout(() => debounced.run(), timeout);
    return debounced;
  } as Debouncer<T, V>;

  debounced.cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    pendingArgs = null;
    pendingThis = undefined;
    return debounced;
  };

  debounced.run = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (pendingArgs === null) return undefined;
    const args = pendingArgs;
    const self = pendingThis;
    pendingArgs = null;
    pendingThis = undefined;
    return cb.apply(self, args);
  };

  return debounced;
}
