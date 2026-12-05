import type { Hotkey, Workbench } from '@mycel/api-v2';

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.hotkeyManager`. Plugins lesen darüber die Kürzel von
 * Befehlen und melden eigene Vorgaben an (Excalidraw, Editing Toolbar).
 *
 * Lesen stimmt mit dem überein, was die Befehle selbst mitbringen. Eigene und nachträglich
 * gesetzte Kürzel merkt sich die Hülle nur: Sie wirken erst, wenn Mycel Kürzel einstellbar macht
 * (`hotkeys.json` fehlt noch).
 */
export class HotkeyManager {
  /** Vom Nutzer gesetzte Kürzel je Befehl. */
  readonly customKeys: Record<string, Hotkey[]> = {};
  readonly #added = new Map<string, Hotkey[]>();

  constructor(private readonly workbench: Workbench) {}

  /** Vorgaben aller Befehle, die welche haben. */
  get defaultKeys(): Record<string, Hotkey[]> {
    const ids = new Set(this.workbench.commands.list().map((command) => command.id));
    for (const id of this.#added.keys()) ids.add(id);
    const result: Record<string, Hotkey[]> = {};
    for (const id of ids) {
      const keys = this.getDefaultHotkeys(id);
      if (keys) result[id] = keys;
    }
    return result;
  }

  getDefaultHotkeys(id: string): Hotkey[] | undefined {
    const added = this.#added.get(id);
    if (added) return added;
    const own = this.workbench.commands.get(id)?.hotkeys;
    return own?.map((hotkey) => ({ ...hotkey }));
  }

  /** Kürzel des Nutzers; `undefined`, wenn für den Befehl nur die Vorgabe gilt. */
  getHotkeys(id: string): Hotkey[] | undefined {
    return this.customKeys[id];
  }

  addDefaultHotkeys(id: string, hotkeys: Hotkey[]): void {
    this.#added.set(id, hotkeys);
  }

  removeDefaultHotkeys(id: string): void {
    this.#added.delete(id);
  }

  setHotkeys(id: string, hotkeys: Hotkey[]): void {
    this.customKeys[id] = hotkeys;
  }

  removeHotkeys(id: string): void {
    delete this.customKeys[id];
  }

  /** Anzeigetext des wirksamen Kürzels, etwa `Ctrl + P`; leer ohne Kürzel. */
  printHotkeyForCommand(id: string): string {
    const hotkey = (this.getHotkeys(id) ?? this.getDefaultHotkeys(id))?.[0];
    if (!hotkey) return '';
    const mod = this.workbench.keymap.isMac ? '⌘' : 'Ctrl';
    return [...hotkey.modifiers.map((m) => (m === 'Mod' ? mod : m)), hotkey.key].join(' + ');
  }

  async load(): Promise<void> {}

  async save(): Promise<void> {}

  bake(): void {}
}
