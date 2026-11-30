type Callback = (...data: unknown[]) => unknown;

interface Listener {
  readonly callback: Callback;
  readonly ctx: unknown;
}

/** Handle auf einen Listener, wie `on()` ihn zurückgibt. Bewusst ohne öffentliche Felder. */
export type EventRef = object;

const owners = new WeakMap<EventRef, { readonly events: Events; readonly name: string }>();
const listeners = new WeakMap<Events, Map<string, Map<EventRef, Listener>>>();

/** Wird von `Component.registerEvent()` genutzt, um einen Listener abzumelden. */
export function detachEventRef(ref: EventRef): void {
  owners.get(ref)?.events.offref(ref);
}

/** Meldet einen Fehler aus einem Listener, ohne die übrigen Listener aufzuhalten. */
function reportListenerError(name: string, error: unknown): void {
  console.error(`Fehler in einem Listener für "${name}":`, error);
}

/**
 * Ereignisse nach Namen, wie in `obsidian.d.ts` deklariert. Grundlage von `Vault`, `Workspace`,
 * `MetadataCache` und anderen Klassen, die Plugins abonnieren (Bauplan 6.2, Stufe 1).
 */
export class Events {
  on(name: string, callback: Callback, ctx?: unknown): EventRef {
    const ref: EventRef = {};
    owners.set(ref, { events: this, name });
    listenersOf(this, name, true)?.set(ref, { callback, ctx });
    return ref;
  }

  off(name: string, callback: Callback): void {
    const byRef = listenersOf(this, name, false);
    if (!byRef) return;
    for (const [ref, listener] of byRef) {
      if (listener.callback === callback) byRef.delete(ref);
    }
  }

  offref(ref: EventRef): void {
    const owner = owners.get(ref);
    if (owner?.events !== this) return;
    listenersOf(this, owner.name, false)?.delete(ref);
  }

  trigger(name: string, ...data: unknown[]): void {
    const byRef = listenersOf(this, name, false);
    if (!byRef) return;
    // Kopie: Listener dürfen sich während des Auslösens an- und abmelden.
    for (const ref of [...byRef.keys()]) {
      if (byRef.has(ref)) this.tryTrigger(ref, data);
    }
  }

  tryTrigger(evt: EventRef, args: unknown[]): void {
    const owner = owners.get(evt);
    const listener = owner && listenersOf(this, owner.name, false)?.get(evt);
    if (!owner || !listener) return;
    try {
      listener.callback.apply(listener.ctx, args);
    } catch (error) {
      reportListenerError(owner.name, error);
    }
  }
}

/**
 * Listener je Name. Als Modulfunktion statt Methode, damit Unterklassen in Plugins keine
 * gleichnamigen Mitglieder überschreiben.
 */
function listenersOf(
  events: Events,
  name: string,
  create: boolean,
): Map<EventRef, Listener> | undefined {
  let byName = listeners.get(events);
  if (!byName) {
    byName = new Map();
    listeners.set(events, byName);
  }
  let byRef = byName.get(name);
  if (!byRef && create) {
    byRef = new Map();
    byName.set(name, byRef);
  }
  return byRef;
}
