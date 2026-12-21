import { formatHotkey, type Hotkey, type Workbench } from '@mycel/api-v2';

function copy(hotkeys: readonly Hotkey[]): Hotkey[] {
  return hotkeys.map((hotkey) => ({ modifiers: [...hotkey.modifiers], key: hotkey.key }));
}

function sameKeys(a: readonly Hotkey[] | undefined, b: readonly Hotkey[] | undefined): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.hotkeyManager`. Plugins lesen darüber die Kürzel von
 * Befehlen (Cmdr, Note Toolbar, Another Quick Switcher, PDF++), binden eigene Kürzel in ihren
 * Dialogen (Iconic über `customKeys`) und melden Vorgaben an (Excalidraw).
 *
 * Die Hülle hat keinen eigenen Zustand: Eigene Kürzel liegen in der {@link CommandRegistry} von
 * API v2, die `hotkeys.json` spiegelt und nach der Keymap, Befehlspalette und Tooltips gehen.
 * `setHotkeys` und `removeHotkeys` wirken sofort, aber erst {@link save} schreibt sie in die
 * Datei, wie es Plugins erwarten, die Kürzel kurz austauschen (Terminal).
 */
export class HotkeyManager {
  /** Ob {@link bakedHotkeys} und {@link bakedIds} zum Stand der Kürzel passen. */
  baked = false;
  /** Alle wirksamen Kürzel nach {@link bake}, je Index mit dem Befehl aus {@link bakedIds}. */
  bakedHotkeys: Hotkey[] = [];
  bakedIds: string[] = [];

  constructor(private readonly workbench: Workbench) {
    workbench.commands.onHotkeysChange(() => (this.baked = false));
  }

  /** Vom Nutzer gesetzte Kürzel je Befehl, als frische Kopie. */
  get customKeys(): Record<string, Hotkey[]> {
    const result: Record<string, Hotkey[]> = {};
    for (const [id, hotkeys] of this.workbench.commands.customHotkeyTable) {
      result[id] = copy(hotkeys);
    }
    return result;
  }

  /** Vorgaben aller Befehle, die welche haben. */
  get defaultKeys(): Record<string, Hotkey[]> {
    const result: Record<string, Hotkey[]> = {};
    for (const command of this.workbench.commands.list()) {
      const keys = this.getDefaultHotkeys(command.id);
      if (keys) result[command.id] = keys;
    }
    return result;
  }

  /**
   * Zuweisen nimmt Mycel nicht an: Vorgaben gehören den Befehlen. Der Setter fehlt nicht, weil
   * Plugins den Wert kurz ersetzen und wiederherstellen (Terminal) und ohne ihn werfen würden.
   */
  set defaultKeys(_value: Record<string, Hotkey[]>) {
    // Bewusst leer, siehe oben.
  }

  getDefaultHotkeys(id: string): Hotkey[] | undefined {
    const keys = this.workbench.commands.defaultHotkeysOf(id);
    return keys.length === 0 ? undefined : copy(keys);
  }

  /** Kürzel des Nutzers; `undefined`, wenn für den Befehl die Vorgabe gilt. */
  getHotkeys(id: string): Hotkey[] | undefined {
    const keys = this.workbench.commands.customHotkeysOf(id);
    return keys ? copy(keys) : undefined;
  }

  addDefaultHotkeys(id: string, hotkeys: Hotkey[]): void {
    this.workbench.commands.setDefaultHotkeys(id, hotkeys);
  }

  removeDefaultHotkeys(id: string): void {
    this.workbench.commands.setDefaultHotkeys(id, null);
  }

  /** Setzt eigene Kürzel; eine leere Liste nimmt dem Befehl jedes Kürzel. */
  setHotkeys(id: string, hotkeys: Hotkey[]): void {
    this.replace(id, copy(hotkeys));
  }

  /** Nimmt eigene Kürzel zurück; danach gilt die Vorgabe. */
  removeHotkeys(id: string): void {
    this.replace(id, null);
  }

  /** Anzeigetext des wirksamen Kürzels wie in der Befehlspalette; leer ohne Kürzel. */
  printHotkeyForCommand(id: string): string {
    const hotkey = this.workbench.commands.hotkeysOf(id)[0];
    return hotkey ? formatHotkey(hotkey, this.workbench.keymap.isMac) : '';
  }

  /** Die Datei liest Mycel mit dem Vault; hier gibt es nichts nachzuladen. */
  async load(): Promise<void> {}

  /** Schreibt, was {@link setHotkeys} und {@link removeHotkeys} geändert haben. */
  async save(): Promise<void> {
    const { commands, config } = this.workbench;
    const saved = config.hotkeys;
    const current = commands.customHotkeyTable;
    const ids = new Set([...saved.keys(), ...current.keys()]);
    const writes: Promise<void>[] = [];
    for (const id of ids) {
      const keys = current.get(id);
      if (!sameKeys(keys, saved.get(id))) writes.push(config.setHotkeys(id, keys ?? null));
    }
    await Promise.all(writes);
  }

  /** Sammelt alle wirksamen Kürzel in {@link bakedHotkeys} und {@link bakedIds}. */
  bake(): void {
    const { commands } = this.workbench;
    const hotkeys: Hotkey[] = [];
    const ids: string[] = [];
    for (const command of commands.list()) {
      for (const hotkey of commands.hotkeysOf(command.id)) {
        hotkeys.push(copy([hotkey])[0] as Hotkey);
        ids.push(command.id);
      }
    }
    this.bakedHotkeys = hotkeys;
    this.bakedIds = ids;
    this.baked = true;
  }

  private replace(id: string, hotkeys: readonly Hotkey[] | null): void {
    const { commands } = this.workbench;
    const table = new Map(commands.customHotkeyTable);
    if (hotkeys === null) table.delete(id);
    else table.set(id, hotkeys);
    commands.setCustomHotkeys(table);
  }
}
