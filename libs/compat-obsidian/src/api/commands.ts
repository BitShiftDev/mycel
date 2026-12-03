import type { CommandDefinition, Disposable, Workbench } from '@mycel/api-v2';
import type { Command } from './plugin';

/**
 * Das Befehlsobjekt eines Plugins zu seiner Definition in API v2, damit `app.commands` dasselbe
 * Objekt liefert, das `addCommand` zurückgegeben hat.
 */
const pluginCommands = new WeakMap<CommandDefinition, Command>();
/** Ersatzobjekte für eigene Befehle der App, stabil je Definition. */
const builtinCommands = new WeakMap<CommandDefinition, Command>();

/** Anmeldungen von Plugin-Befehlen nach voller ID, für `app.commands.removeCommand`. */
const registrations = new Map<string, Disposable>();

/** Merkt sich das Befehlsobjekt eines Plugins; nur für `Plugin.addCommand`. */
export function rememberPluginCommand(
  definition: CommandDefinition,
  command: Command,
  registration: Disposable,
): void {
  pluginCommands.set(definition, command);
  registrations.set(definition.id, registration);
}

function toCommand(definition: CommandDefinition): Command {
  const known = pluginCommands.get(definition) ?? builtinCommands.get(definition);
  if (known) return known;
  const command: Command = {
    id: definition.id,
    name: definition.name,
    ...(definition.icon === undefined ? {} : { icon: definition.icon }),
    ...(definition.hotkeys === undefined
      ? {}
      : { hotkeys: definition.hotkeys.map((hotkey) => ({ ...hotkey })) }),
    checkCallback: (checking) => {
      const enabled = definition.isEnabled?.() ?? true;
      if (!checking && enabled) definition.run();
      return enabled;
    },
  };
  builtinCommands.set(definition, command);
  return command;
}

/**
 * `app.commands`: kein offizielles API, aber von 28 der Top-100-Plugins genutzt, meist für
 * `executeCommandById` (Bauplan 6.2, Stufe 3). Bildet auf die {@link CommandRegistry} ab, die
 * auch Befehlspalette und Kürzel nutzen.
 */
export class Commands {
  constructor(private readonly workbench: Workbench) {}

  /** Alle Befehle nach ID, eigene wie die von Plugins. */
  get commands(): Record<string, Command> {
    return Object.fromEntries(
      this.workbench.commands.list().map((definition) => [definition.id, toCommand(definition)]),
    );
  }

  listCommands(): Command[] {
    return this.workbench.commands.list().map(toCommand);
  }

  findCommand(id: string): Command | undefined {
    const definition = this.workbench.commands.get(id);
    return definition ? toCommand(definition) : undefined;
  }

  /** @returns `false`, wenn es den Befehl nicht gibt oder er gerade nicht ausführbar ist. */
  executeCommandById(id: string): boolean {
    return this.workbench.commands.execute(id);
  }

  executeCommand(command: Pick<Command, 'id'>): boolean {
    return this.executeCommandById(command.id);
  }

  /**
   * Entfernt einen Befehl eines Plugins über die volle ID (`plugin-id:befehl`), wie Periodic Notes
   * es beim Umschalten seiner Zeiträume tut. Eigene Befehle von Mycel bleiben.
   */
  removeCommand(id: string): void {
    registrations.get(id)?.dispose();
    registrations.delete(id);
  }
}
