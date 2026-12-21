/**
 * Eigene Tastenkürzel im Format von `hotkeys.json` (Bauplan 6.2, Stufe 3: `app.hotkeyManager`).
 *
 * Die Datei ordnet Befehls-IDs eine Liste von Kürzeln zu, etwa
 * `{ "editor:toggle-bold": [{ "modifiers": ["Mod"], "key": "B" }] }`. Eine leere Liste heißt:
 * der Befehl hat bewusst kein Kürzel, auch nicht seine Vorgabe. Das Format ist Schnittstelle,
 * weil Plugins es über `hotkeyManager.customKeys` lesen und Obsidian den Vault weiter öffnet.
 *
 * In `.mycel/hotkeys.json` steht zusätzlich `null` für „wieder die Vorgabe“: Nur so lässt sich
 * ein Kürzel aus `.obsidian/hotkeys.json` in Mycel zurücksetzen, ohne Obsidians Datei zu ändern.
 */

export type HotkeyModifier = 'Mod' | 'Ctrl' | 'Meta' | 'Shift' | 'Alt';

/** Ein Kürzel, gleich aufgebaut wie `Hotkey` in API v2 und in `obsidian.d.ts`. */
export interface HotkeyBinding {
  readonly modifiers: readonly HotkeyModifier[];
  readonly key: string;
}

/** Befehls-ID → eigene Kürzel; eine leere Liste nimmt die Vorgabe weg. */
export type HotkeyTable = ReadonlyMap<string, readonly HotkeyBinding[]>;

const MODIFIERS: ReadonlySet<string> = new Set(['Mod', 'Ctrl', 'Meta', 'Shift', 'Alt']);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Ein Kürzel aus der Datei oder `null`, wenn es nicht lesbar ist. */
export function parseHotkeyBinding(value: unknown): HotkeyBinding | null {
  if (!isObject(value)) return null;
  const { key, modifiers } = value;
  if (typeof key !== 'string' || key === '') return null;
  if (modifiers !== undefined && !Array.isArray(modifiers)) return null;
  const list = (modifiers ?? []) as unknown[];
  if (!list.every((modifier) => typeof modifier === 'string' && MODIFIERS.has(modifier))) {
    return null;
  }
  return { modifiers: [...new Set(list as HotkeyModifier[])], key };
}

/**
 * Liest die Einträge einer `hotkeys.json`. Unlesbare Kürzel fallen weg, der Rest des Eintrags
 * bleibt; `null` steht für „Vorgabe“ (nur in der eigenen Datei sinnvoll, siehe oben).
 */
export function parseHotkeyFile(
  json: Record<string, unknown>,
): Map<string, HotkeyBinding[] | null> {
  const table = new Map<string, HotkeyBinding[] | null>();
  for (const [id, entry] of Object.entries(json)) {
    if (entry === null) table.set(id, null);
    else if (Array.isArray(entry)) {
      table.set(
        id,
        entry.map(parseHotkeyBinding).filter((hotkey): hotkey is HotkeyBinding => !!hotkey),
      );
    }
  }
  return table;
}

/**
 * Wirksame eigene Kürzel: die Einträge aus `.mycel/hotkeys.json` über denen aus
 * `.obsidian/hotkeys.json`; `null` in der eigenen Datei hebt einen Eintrag auf.
 */
export function mergeHotkeyFiles(
  base: Record<string, unknown>,
  own: Record<string, unknown>,
): Map<string, readonly HotkeyBinding[]> {
  const merged = new Map<string, HotkeyBinding[] | null>(parseHotkeyFile(base));
  for (const [id, entry] of parseHotkeyFile(own)) merged.set(id, entry);
  const table = new Map<string, readonly HotkeyBinding[]>();
  for (const [id, entry] of merged) if (entry !== null) table.set(id, entry);
  return table;
}

/** Ein Kürzel als JSON wie in `hotkeys.json`, als Kopie. */
export function hotkeyBindingToJson(hotkey: HotkeyBinding): {
  modifiers: HotkeyModifier[];
  key: string;
} {
  return { modifiers: [...hotkey.modifiers], key: hotkey.key };
}
