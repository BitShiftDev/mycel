import { matchesHotkey, type Hotkey, type KeyContext } from '../keymap/hotkey';
import { type Disposable, toDisposable } from '../lifecycle/disposable';

/** Ein Befehl für Befehlspalette, Hotkeys und Menüs (Bauplan 5: Command-Registry). */
export interface CommandDefinition {
  /** Global eindeutig, bei Plugins mit Präfix `<plugin-id>:`. */
  readonly id: string;
  /** Anzeigename in der Befehlspalette. */
  readonly name: string;
  readonly icon?: string;
  /** Standardkürzel; der {@link Keymap} führt den Befehl damit aus. */
  readonly hotkeys?: readonly Hotkey[];
  /** Ob der Befehl im aktuellen Zustand ausführbar ist; ohne Angabe immer. */
  isEnabled?(): boolean;
  run(): unknown;
}

export class DuplicateCommandError extends Error {
  constructor(readonly commandId: string) {
    super(`Befehl "${commandId}" ist bereits registriert.`);
    this.name = 'DuplicateCommandError';
  }
}

/** Alle Befehle der App, eigene wie die von Plugins. */
export class CommandRegistry {
  private readonly commands = new Map<string, CommandDefinition>();

  /** Registriert einen Befehl. `dispose()` auf dem Ergebnis meldet ihn wieder ab. */
  register(command: CommandDefinition): Disposable {
    if (this.commands.has(command.id)) throw new DuplicateCommandError(command.id);
    this.commands.set(command.id, command);
    return toDisposable(() => {
      if (this.commands.get(command.id) === command) this.commands.delete(command.id);
    });
  }

  get(id: string): CommandDefinition | undefined {
    return this.commands.get(id);
  }

  /** Alle Befehle in Registrierungsreihenfolge. */
  list(): CommandDefinition[] {
    return [...this.commands.values()];
  }

  /** Befehle, die gerade ausführbar sind, etwa für die Befehlspalette. */
  listEnabled(): CommandDefinition[] {
    return this.list().filter((command) => command.isEnabled?.() ?? true);
  }

  /**
   * Der Befehl mit diesem Kürzel. Teilen sich mehrere Befehle ein Kürzel, gewinnt der zuletzt
   * registrierte, der gerade ausführbar ist; so können Plugins Standardkürzel übernehmen.
   */
  findByHotkey(context: KeyContext, isMac: boolean): CommandDefinition | undefined {
    return this.list()
      .reverse()
      .find(
        (command) =>
          (command.hotkeys ?? []).some((hotkey) => matchesHotkey(context, hotkey, isMac)) &&
          (command.isEnabled?.() ?? true),
      );
  }

  /**
   * Führt einen Befehl aus, wenn es ihn gibt und er ausführbar ist.
   * @returns `false`, wenn der Befehl fehlt oder gerade nicht ausführbar ist.
   */
  execute(id: string): boolean {
    const command = this.commands.get(id);
    if (!command || !(command.isEnabled?.() ?? true)) return false;
    command.run();
    return true;
  }
}
