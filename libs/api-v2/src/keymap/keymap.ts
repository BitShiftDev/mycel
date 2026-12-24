import type { LeafMode } from '@mycel/core';
import type { CommandRegistry } from '../commands/command-registry';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import { detectMac, keyContextOf, type Modifier } from './hotkey';
import { isolateOpenSelects } from './open-select';
import { Scope } from './scope';

export interface KeymapOptions {
  /** Befehle, deren Kürzel gelten, solange der aktive Bereich bis zum Wurzelbereich reicht. */
  readonly commands?: CommandRegistry;
  /** Standard: aus `navigator` erkannt. */
  readonly isMac?: boolean;
}

type UserEvent = MouseEvent | KeyboardEvent | TouchEvent | PointerEvent;

/**
 * Verteilt Tastendrücke (Bauplan 5, P2: Hotkeys; Bauplan 6.2, Stufe 2: `Keymap`/`Scope`).
 *
 * Die Bereiche bilden einen Stapel; der oberste ist aktiv und reicht Unbehandeltes an seine
 * Elternbereiche weiter. Erreicht ein Tastendruck dabei den {@link rootScope}, gelten zuletzt die
 * Kürzel der Befehle. Ein Modal mit eigenem Bereich ohne Eltern sperrt so die App-Kürzel.
 *
 * Ereignisse, die schon jemand behandelt hat (`defaultPrevented`, etwa der Editor), und
 * Eingaben während einer IME-Komposition bleiben unberührt.
 */
export class Keymap {
  readonly isMac: boolean;
  /** Bereich der App; Plugins hängen eigene Bereiche als Kinder darunter. */
  readonly rootScope = new Scope();
  private readonly commands: CommandRegistry | null;
  private readonly stack: Scope[] = [];
  /** Tastendrücke, die {@link handleScopeKey} schon einem Bereich gegeben hat. */
  private readonly delivered = new WeakSet<KeyboardEvent>();

  constructor(options: KeymapOptions = {}) {
    this.commands = options.commands ?? null;
    this.isMac = options.isMac ?? detectMac();
  }

  /** Der Bereich, der Tastendrücke als Erster bekommt. */
  get activeScope(): Scope {
    return this.stack.at(-1) ?? this.rootScope;
  }

  /** {@link rootScope} als Methode: Plugins fragen ihn so ab (Bauplan 6.2, Stufe 3). */
  getRootScope(): Scope {
    return this.rootScope;
  }

  /** Macht einen Bereich aktiv; war er schon auf dem Stapel, wandert er nach oben. */
  pushScope(scope: Scope): void {
    this.removeFromStack(scope);
    this.stack.push(scope);
  }

  /** Nimmt einen Bereich vom Stapel; war er aktiv, wird der darunter aktiv. */
  popScope(scope: Scope): void {
    this.removeFromStack(scope);
  }

  /**
   * Gibt einen Tastendruck an den aktiven Bereich und seine Eltern, zuletzt an die Befehle.
   * @returns ob jemand ihn behandelt hat.
   */
  handleKeydown(event: KeyboardEvent): boolean {
    if (this.delivered.has(event)) return true;
    if (event.defaultPrevented || event.isComposing) return false;
    const context = keyContextOf(event, this.isMac);
    let reachedRoot = false;
    for (let scope: Scope | null = this.activeScope; scope; scope = scope.parent) {
      if (scope.handleKey(event, context, this.isMac)) return true;
      if (scope === this.rootScope) reachedRoot = true;
    }
    if (!reachedRoot || !this.commands) return false;
    const command = this.commands.findByHotkey(context, this.isMac);
    if (!command || !this.commands.execute(command.id)) return false;
    event.preventDefault();
    return true;
  }

  /**
   * Gibt einen Tastendruck nur an einen Bereich, ohne Elternbereiche und Befehle: für Stellen, die
   * Tasten vor dem Dokument abfangen müssen, etwa eine Vorschlagsliste im Editor, bevor CodeMirror
   * Pfeiltasten und Eingabe selbst nutzt (Bauplan 6.2: `EditorSuggest`). Hat ein Listener gepasst,
   * übergeht {@link handleKeydown} dasselbe Ereignis danach, damit er nicht zweimal läuft.
   * @returns ob der Listener das Ereignis verbraucht hat (`preventDefault`).
   */
  handleScopeKey(scope: Scope, event: KeyboardEvent): boolean {
    if (event.defaultPrevented || event.isComposing) return false;
    if (!scope.handleKey(event, keyContextOf(event, this.isMac), this.isMac)) return false;
    this.delivered.add(event);
    return event.defaultPrevented;
  }

  /** Lauscht auf Tastendrücke in einem Dokument, auch in Popout-Fenstern. */
  attach(document: Document): Disposable {
    const listener = (event: KeyboardEvent) => void this.handleKeydown(event);
    document.addEventListener('keydown', listener);
    const selects = isolateOpenSelects(document);
    return toDisposable(() => {
      document.removeEventListener('keydown', listener);
      selects.dispose();
    });
  }

  private removeFromStack(scope: Scope): void {
    const index = this.stack.lastIndexOf(scope);
    if (index >= 0) this.stack.splice(index, 1);
  }

  /** Ob ein Modifikator gedrückt ist; `Mod` ist die Befehlstaste unter macOS, sonst Strg. */
  static isModifier(event: UserEvent, modifier: Modifier): boolean {
    const isMac = detectMac();
    switch (modifier) {
      case 'Mod':
        return isMac ? event.metaKey : event.ctrlKey;
      case 'Ctrl':
        return event.ctrlKey;
      case 'Meta':
        return event.metaKey;
      case 'Shift':
        return event.shiftKey;
      case 'Alt':
        return event.altKey;
    }
  }

  /**
   * Wohin ein Klick oder Tastendruck öffnen soll, wie in `obsidian.d.ts` beschrieben: Mod oder
   * mittlere Maustaste → neuer Tab, Mod+Alt → Teilung, Mod+Alt+Umschalt → neues Fenster.
   */
  static isModEvent(event?: UserEvent | null): LeafMode {
    if (!event) return false;
    const mod = Keymap.isModifier(event, 'Mod');
    const middle = 'button' in event && event.type !== 'keydown' && event.button === 1;
    if (mod && event.altKey && event.shiftKey) return 'window';
    if (mod && event.altKey) return 'split';
    if (mod || middle) return 'tab';
    return false;
  }
}
