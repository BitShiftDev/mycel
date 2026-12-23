import { currentLanguage, t, textComparer } from '@mycel/i18n';
import {
  formatHotkey,
  hotkeyId,
  keyContextOf,
  normalizeKey,
  type CommandRegistry,
  type Hotkey,
  type Modifier,
} from '@mycel/api-v2';

/** Welche Befehle die Liste zeigt. */
export type HotkeyFilter = 'all' | 'assigned' | 'custom' | 'conflict';

export const HOTKEY_FILTERS: readonly (readonly [HotkeyFilter, string])[] = [
  ['all', t('hotkeys.filterAll')],
  ['assigned', t('hotkeys.filterAssigned')],
  ['custom', t('hotkeys.filterCustom')],
  ['conflict', t('hotkeys.filterConflict')],
];

/** Ein Befehl, wie ihn der Tab zeigt. */
export interface HotkeyEntry {
  readonly id: string;
  readonly name: string;
  /** Wirksame Kürzel. */
  readonly hotkeys: readonly Hotkey[];
  readonly defaults: readonly Hotkey[];
  /** Ob der Nutzer selbst Kürzel festgelegt hat (auch „keins“). */
  readonly custom: boolean;
  /** Je eigenem Kürzel (kanonische Form) die Namen anderer Befehle mit demselben Kürzel. */
  readonly conflicts: ReadonlyMap<string, readonly string[]>;
}

/** Alle Befehle mit ihren Kürzeln und Doppelbelegungen, nach Namen sortiert. */
export function hotkeyEntries(commands: CommandRegistry, isMac: boolean): HotkeyEntry[] {
  const list = commands.list();
  const owners = new Map<string, string[]>();
  for (const command of list) {
    for (const hotkey of commands.hotkeysOf(command.id)) {
      const key = hotkeyId(hotkey, isMac);
      const names = owners.get(key) ?? [];
      if (!names.includes(command.name)) names.push(command.name);
      owners.set(key, names);
    }
  }
  const entries = list.map((command): HotkeyEntry => {
    const hotkeys = commands.hotkeysOf(command.id);
    const conflicts = new Map<string, string[]>();
    for (const hotkey of hotkeys) {
      const key = hotkeyId(hotkey, isMac);
      const others = (owners.get(key) ?? []).filter((name) => name !== command.name);
      if (others.length > 0) conflicts.set(key, others);
    }
    return {
      id: command.id,
      name: command.name,
      hotkeys,
      defaults: commands.defaultHotkeysOf(command.id),
      custom: commands.customHotkeysOf(command.id) !== undefined,
      conflicts,
    };
  });
  const compare = textComparer();
  return entries.sort((a, b) => compare(a.name, b.name));
}

/**
 * Ob ein Befehl zur Suche passt: jedes Wort im Namen oder in der Befehls-ID, oder die Suche steckt
 * in einem angezeigten Kürzel („strg+b“, „umschalt“).
 */
export function matchesQuery(entry: HotkeyEntry, query: string, isMac: boolean): boolean {
  const needle = query.trim().toLocaleLowerCase(currentLanguage());
  if (needle === '') return true;
  const haystack = `${entry.name} ${entry.id}`.toLocaleLowerCase(currentLanguage());
  if (needle.split(/\s+/).every((word) => haystack.includes(word))) return true;
  const compact = needle.replace(/\s+/g, '');
  return entry.hotkeys.some((hotkey) =>
    formatHotkey(hotkey, isMac).toLocaleLowerCase(currentLanguage()).includes(compact),
  );
}

/** Ob ein Befehl ein bestimmtes Kürzel hat (Suche per Tastendruck). */
export function hasHotkey(entry: HotkeyEntry, hotkey: Hotkey, isMac: boolean): boolean {
  const wanted = hotkeyId(hotkey, isMac);
  return entry.hotkeys.some((own) => hotkeyId(own, isMac) === wanted);
}

export function matchesFilter(entry: HotkeyEntry, filter: HotkeyFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'assigned':
      return entry.hotkeys.length > 0;
    case 'custom':
      return entry.custom;
    case 'conflict':
      return entry.conflicts.size > 0;
  }
}

/** Tasten, die allein ein Kürzel sein dürfen: Funktionstasten. */
const FUNCTION_KEY = /^F([1-9]|1\d|2[0-4])$/;

/**
 * Warum ein Kürzel nicht taugt, als Satz; `null`, wenn es geht. Ohne Strg, Alt oder ⌘ gingen
 * Buchstaben, Leertaste, Pfeile und Eingabe beim Schreiben verloren; erlaubt sind dort nur
 * Funktionstasten.
 */
export function checkHotkey(hotkey: Hotkey, isMac: boolean): string | null {
  const strong = hotkey.modifiers.some((modifier) => modifier !== 'Shift');
  if (strong || FUNCTION_KEY.test(normalizeKey(hotkey.key))) return null;
  const keys = isMac ? t('hotkeys.modifiersMac') : t('hotkeys.modifiers');
  return t('hotkeys.needsModifier', { hotkey: formatHotkey(hotkey, isMac), modifiers: keys });
}

/** Die Liste mit einem weiteren Kürzel; schon vorhandene kommen nicht doppelt hinein. */
export function withHotkey(
  hotkeys: readonly Hotkey[],
  hotkey: Hotkey,
  isMac: boolean,
): readonly Hotkey[] {
  const wanted = hotkeyId(hotkey, isMac);
  if (hotkeys.some((own) => hotkeyId(own, isMac) === wanted)) return hotkeys;
  return [...hotkeys, hotkey];
}

/** Ob zwei Listen dieselben Kürzel in derselben Reihenfolge enthalten. */
export function sameHotkeys(a: readonly Hotkey[], b: readonly Hotkey[], isMac: boolean): boolean {
  return (
    a.length === b.length &&
    a.every((hotkey, index) => {
      const other = b[index];
      return other !== undefined && hotkeyId(hotkey, isMac) === hotkeyId(other, isMac);
    })
  );
}

/** Beschreibung unter dem Namen: Vorgabe, Abweichung und Doppelbelegung in Klartext. */
export function describeEntry(entry: HotkeyEntry, isMac: boolean): string {
  const parts: string[] = [];
  const defaults = entry.defaults.map((hotkey) => formatHotkey(hotkey, isMac)).join(', ');
  if (entry.custom && !sameHotkeys(entry.hotkeys, entry.defaults, isMac)) {
    parts.push(
      defaults ? t('hotkeys.customWithDefault', { hotkeys: defaults }) : t('hotkeys.custom'),
    );
  }
  for (const [key, names] of entry.conflicts) {
    const hotkey = entry.hotkeys.find((own) => hotkeyId(own, isMac) === key);
    if (!hotkey) continue;
    const quoted = names.map((name) => t('hotkeys.quoted', { name })).join(', ');
    parts.push(t('hotkeys.alsoUsedBy', { hotkey: formatHotkey(hotkey, isMac), commands: quoted }));
  }
  return parts.join(' ');
}

/** Tasten, die allein kein Kürzel sind. */
const MODIFIER_KEYS: ReadonlySet<string> = new Set([
  'Control',
  'Meta',
  'Shift',
  'Alt',
  'AltGraph',
  'OS',
  'Hyper',
  'Super',
  'CapsLock',
  'Fn',
  'FnLock',
  'Dead',
  'Unidentified',
  'Process',
]);

/**
 * Das Kürzel zu einem Tastendruck beim Festlegen oder Suchen; `null`, solange nur
 * Modifikatoren gedrückt sind. Buchstaben und Ziffern kommen unabhängig von Belegung und Umschalt
 * aus `code` (Umschalt+1 ergibt `1`, nicht `!`), groß geschrieben wie in `hotkeys.json`.
 */
export function hotkeyFromEvent(event: KeyboardEvent, isMac: boolean): Hotkey | null {
  if (MODIFIER_KEYS.has(event.key) || event.isComposing) return null;
  const context = keyContextOf(event, isMac);
  const modifiers = context.modifiers.split(',').filter(Boolean) as Modifier[];
  return { modifiers, key: context.vkey };
}
