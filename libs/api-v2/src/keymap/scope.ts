import { normalizeKey, normalizeModifiers, type KeyContext, type Modifier } from './hotkey';

/**
 * Reagiert auf einen Tastendruck. Gibt der Listener `false` zurück, wird `preventDefault()`
 * gerufen; so beschreibt es `obsidian.d.ts` für `KeymapEventListener`.
 */
export type KeyListener = (event: KeyboardEvent, context: KeyContext) => unknown;

/** Ein angemeldeter Listener; `modifiers` und `key` wie in `KeymapInfo` (`'Mod,Shift'`). */
export interface KeyHandler {
  readonly scope: Scope;
  readonly modifiers: string | null;
  readonly key: string | null;
  readonly func: KeyListener;
}

interface Registration {
  readonly handler: KeyHandler;
  readonly modifiers: readonly Modifier[] | null;
}

/**
 * Ein Bereich, der Tastendrücke empfängt, etwa ein offenes Modal (Bauplan 6.2, Stufe 2:
 * `Keymap`/`Scope`). Nur der oberste Bereich im {@link Keymap} ist aktiv; was er nicht behandelt,
 * reicht er an seinen Elternbereich weiter.
 *
 * Signatur wie `Scope` in `obsidian.d.ts`, damit die Kompatibilitätsschicht die Klasse direkt
 * herausgeben kann; Plugins legen Bereiche selbst an und übergeben sie an `keymap.pushScope`.
 */
export class Scope {
  readonly parent: Scope | null;
  private readonly registrations: Registration[] = [];

  constructor(parent?: Scope | null) {
    this.parent = parent ?? null;
  }

  /**
   * Die angemeldeten Listener in Anmeldereihenfolge. Nicht Teil der öffentlichen API, aber Plugins
   * suchen darin, um einzelne Tasten abzumelden oder zu ersetzen (Bauplan 6.2, Stufe 3; im Korpus
   * Various Complements).
   */
  get keys(): KeyHandler[] {
    return this.registrations.map((entry) => entry.handler);
  }

  /**
   * Meldet einen Listener an. `null` als Modifikatoren oder Taste passt auf alles. Später
   * angemeldete Listener haben Vorrang, solche mit Taste vor denen ohne.
   */
  register(
    modifiers: readonly Modifier[] | null,
    key: string | null,
    func: KeyListener,
  ): KeyHandler {
    // Plugins sind JavaScript und lassen die Angaben auch weg (`register(void 0, 'Escape', …)`).
    const wanted = modifiers ? [...modifiers] : null;
    const handler: KeyHandler = {
      scope: this,
      modifiers: wanted ? wanted.join(',') : null,
      key: key ?? null,
      func,
    };
    this.registrations.push({ handler, modifiers: wanted });
    return handler;
  }

  unregister(handler: KeyHandler): void {
    const index = this.registrations.findIndex((entry) => entry.handler === handler);
    if (index >= 0) this.registrations.splice(index, 1);
  }

  /**
   * Gibt den Tastendruck an den passenden Listener dieses Bereichs, ohne Elternbereiche.
   * @returns ob ein Listener gepasst hat.
   */
  handleKey(event: KeyboardEvent, context: KeyContext, isMac: boolean): boolean {
    const candidates = [...this.registrations].reverse();
    const ordered = [
      ...candidates.filter((entry) => entry.handler.key !== null),
      ...candidates.filter((entry) => entry.handler.key === null),
    ];
    for (const { handler, modifiers } of ordered) {
      if (modifiers !== null && normalizeModifiers(modifiers, isMac) !== context.modifiers) {
        continue;
      }
      if (handler.key !== null) {
        const key = normalizeKey(handler.key);
        if (key !== context.vkey && key !== normalizeKey(context.key)) continue;
      }
      if (handler.func(event, context) === false) event.preventDefault();
      return true;
    }
    return false;
  }
}
