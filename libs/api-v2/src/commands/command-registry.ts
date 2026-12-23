import { t } from '@mycel/i18n';
import { Emitter, type Unsubscribe } from '@mycel/core';
import { matchesHotkey, type Hotkey, type KeyContext } from '../keymap/hotkey';
import { type Disposable, toDisposable } from '../lifecycle/disposable';

/** Ein Befehl für Befehlspalette, Hotkeys und Menüs (Bauplan 5: Command-Registry). */
export interface CommandDefinition {
  /** Global eindeutig, bei Plugins mit Präfix `<plugin-id>:`. */
  readonly id: string;
  /** Anzeigename in der Befehlspalette. */
  readonly name: string;
  readonly icon?: string;
  /**
   * Standardkürzel. Wirksam ist {@link CommandRegistry.hotkeysOf}: eigene Kürzel des Nutzers
   * gehen vor.
   */
  readonly hotkeys?: readonly Hotkey[];
  /** Ob der Befehl im aktuellen Zustand ausführbar ist; ohne Angabe immer. */
  isEnabled?(): boolean;
  run(): unknown;
}

export class DuplicateCommandError extends Error {
  constructor(readonly commandId: string) {
    super(t('errors.commandExists', { id: commandId }));
    this.name = 'DuplicateCommandError';
  }
}

const NO_HOTKEYS: readonly Hotkey[] = [];

/**
 * Alle Befehle der App, eigene wie die von Plugins, samt ihrer Kürzel.
 *
 * Kürzel kommen aus drei Quellen, die erste vorhandene gilt: eigene des Nutzers
 * (`hotkeys.json`, über {@link setCustomHotkeys}), nachgemeldete Vorgaben von Plugins
 * (`hotkeyManager.addDefaultHotkeys`) und die Vorgaben der Befehle selbst. Eine leere eigene Liste
 * heißt „kein Kürzel“ (Bauplan 6.2, Stufe 3).
 */
export class CommandRegistry {
  private readonly commands = new Map<string, CommandDefinition>();
  private custom: ReadonlyMap<string, readonly Hotkey[]> = new Map();
  private readonly addedDefaults = new Map<string, readonly Hotkey[]>();
  private readonly hotkeyChanges = new Emitter<void>();
  private readonly changes = new Emitter<void>();

  /** Registriert einen Befehl. `dispose()` auf dem Ergebnis meldet ihn wieder ab. */
  register(command: CommandDefinition): Disposable {
    if (this.commands.has(command.id)) throw new DuplicateCommandError(command.id);
    this.commands.set(command.id, command);
    this.changes.emit();
    return toDisposable(() => {
      if (this.commands.get(command.id) !== command) return;
      this.commands.delete(command.id);
      this.changes.emit();
    });
  }

  /** Meldet jeden Befehl, der dazukommt oder wegfällt, etwa mit seinem Plugin. */
  onChange(listener: () => void): Unsubscribe {
    return this.changes.on(listener);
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

  /** Die wirksamen Kürzel eines Befehls (eigene, sonst Vorgabe); leer ohne Kürzel. */
  hotkeysOf(id: string): readonly Hotkey[] {
    return this.custom.get(id) ?? this.defaultHotkeysOf(id);
  }

  /** Vorgabe eines Befehls: von einem Plugin nachgemeldet oder aus seiner Definition. */
  defaultHotkeysOf(id: string): readonly Hotkey[] {
    return this.addedDefaults.get(id) ?? this.commands.get(id)?.hotkeys ?? NO_HOTKEYS;
  }

  /** Eigene Kürzel des Nutzers; `undefined`, wenn die Vorgabe gilt. */
  customHotkeysOf(id: string): readonly Hotkey[] | undefined {
    return this.custom.get(id);
  }

  /** Alle eigenen Kürzel nach Befehls-ID, auch für Befehle, die es gerade nicht gibt. */
  get customHotkeyTable(): ReadonlyMap<string, readonly Hotkey[]> {
    return this.custom;
  }

  /** Ersetzt alle eigenen Kürzel, etwa nach dem Lesen von `hotkeys.json`. */
  setCustomHotkeys(table: ReadonlyMap<string, readonly Hotkey[]>): void {
    this.custom = new Map(table);
    this.hotkeyChanges.emit();
  }

  /**
   * Meldet eine Vorgabe für einen Befehl nach, auch für einen, den es noch nicht gibt; `null`
   * nimmt sie zurück. Gilt nur, solange der Nutzer keine eigenen Kürzel gesetzt hat.
   */
  setDefaultHotkeys(id: string, hotkeys: readonly Hotkey[] | null): void {
    if (hotkeys === null) {
      if (!this.addedDefaults.delete(id)) return;
    } else
      this.addedDefaults.set(
        id,
        hotkeys.map((hotkey) => ({ ...hotkey })),
      );
    this.hotkeyChanges.emit();
  }

  /** Meldet geänderte Kürzel (eigene oder nachgemeldete Vorgaben). */
  onHotkeysChange(listener: () => void): Unsubscribe {
    return this.hotkeyChanges.on(listener);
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
          this.hotkeysOf(command.id).some((hotkey) => matchesHotkey(context, hotkey, isMac)) &&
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
