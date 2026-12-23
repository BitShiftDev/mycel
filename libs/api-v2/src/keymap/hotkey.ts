import { t } from '@mycel/i18n';

/**
 * Tastenkürzel: Darstellung, Vergleich und Anzeige (Bauplan 5, P2: Befehlspalette und Hotkeys).
 *
 * `Mod` steht für die Befehlstaste unter macOS und für Strg sonst, wie in `obsidian.d.ts`
 * beschrieben. Intern wird jedes Kürzel und jedes Tastaturereignis auf eine kanonische Form
 * gebracht (`Mod,Shift+P`), damit Vergleiche nur Zeichenketten vergleichen.
 */

export type Modifier = 'Mod' | 'Ctrl' | 'Meta' | 'Shift' | 'Alt';

export interface Hotkey {
  readonly modifiers: readonly Modifier[];
  /** Wert aus `KeyboardEvent.key`, etwa `P`, `Enter` oder `ArrowUp`. */
  readonly key: string;
}

/** Was ein Tastendruck ausgelöst hat, normalisiert. */
export interface KeyContext {
  /** Gedrückte Modifikatoren, kanonisch sortiert und mit Komma getrennt, etwa `Mod,Shift`. */
  readonly modifiers: string;
  /** `KeyboardEvent.key` unverändert. */
  readonly key: string;
  /**
   * Die Taste unabhängig von Modifikatoren und Tastaturbelegung: Buchstaben und Ziffern aus
   * `KeyboardEvent.code` (Alt+P unter macOS liefert sonst `π`), groß geschrieben.
   */
  readonly vkey: string;
}

const ORDER: readonly Modifier[] = ['Mod', 'Ctrl', 'Meta', 'Alt', 'Shift'];

/** Erkennt macOS im Renderer; ohne `navigator` (Tests, Worker) gilt „kein Mac“. */
export function detectMac(): boolean {
  const navigator = (globalThis as { navigator?: { platform?: string; userAgent?: string } })
    .navigator;
  const platform = navigator?.platform ?? navigator?.userAgent ?? '';
  return /mac|iphone|ipad/i.test(platform);
}

/**
 * Bringt Modifikatoren auf die kanonische Form: `Ctrl` (sonst) bzw. `Meta` (macOS) wird zu `Mod`,
 * Doppelte fallen weg, die Reihenfolge ist fest.
 */
export function normalizeModifiers(modifiers: readonly string[], isMac: boolean): string {
  const set = new Set<string>();
  for (const modifier of modifiers) {
    if ((modifier === 'Ctrl' && !isMac) || (modifier === 'Meta' && isMac)) set.add('Mod');
    else set.add(modifier);
  }
  return ORDER.filter((modifier) => set.has(modifier)).join(',');
}

/** Normalisiert einen Tastennamen für den Vergleich: einzelne Zeichen groß, Leertaste als `Space`. */
export function normalizeKey(key: string): string {
  if (key === ' ') return 'Space';
  return key.length === 1 ? key.toUpperCase() : key;
}

/** Liest Modifikatoren und Taste aus einem Tastaturereignis. */
export function keyContextOf(event: KeyboardEvent, isMac: boolean): KeyContext {
  const pressed: Modifier[] = [];
  if (event.ctrlKey) pressed.push('Ctrl');
  if (event.metaKey) pressed.push('Meta');
  if (event.altKey) pressed.push('Alt');
  if (event.shiftKey) pressed.push('Shift');
  const code = event.code ?? '';
  let vkey = normalizeKey(event.key);
  if (/^Key[A-Z]$/.test(code)) vkey = code.slice(3);
  else if (/^Digit\d$/.test(code)) vkey = code.slice(5);
  return { modifiers: normalizeModifiers(pressed, isMac), key: event.key, vkey };
}

/** Kanonische Form eines Kürzels, etwa `Mod,Shift+P`. */
export function hotkeyId(hotkey: Hotkey, isMac: boolean): string {
  return `${normalizeModifiers(hotkey.modifiers, isMac)}+${normalizeKey(hotkey.key)}`;
}

/** Ob ein Tastendruck zu einem Kürzel passt. */
export function matchesHotkey(context: KeyContext, hotkey: Hotkey, isMac: boolean): boolean {
  if (normalizeModifiers(hotkey.modifiers, isMac) !== context.modifiers) return false;
  const key = normalizeKey(hotkey.key);
  return key === context.vkey || key === normalizeKey(context.key);
}

const KEY_LABELS: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Enter: '↵',
  Escape: 'Esc',
  Space: t('keys.space'),
  Backspace: '⌫',
  Delete: t('keys.delete'),
  Tab: '⇥',
};

const MAC_MODIFIERS: Readonly<Record<string, string>> = {
  Mod: '⌘',
  Meta: '⌘',
  Ctrl: '⌃',
  Alt: '⌥',
  Shift: '⇧',
};

const MODIFIER_LABELS: Readonly<Record<string, string>> = {
  Mod: t('keys.ctrl'),
  Ctrl: t('keys.ctrl'),
  Meta: 'Win',
  Alt: 'Alt',
  Shift: t('keys.shift'),
};

/** Anzeige eines Kürzels für Menüs und die Befehlspalette, etwa `Strg+Umschalt+P` oder `⇧⌘P`. */
export function formatHotkey(hotkey: Hotkey, isMac: boolean): string {
  const modifiers = normalizeModifiers(hotkey.modifiers, isMac).split(',').filter(Boolean);
  const key = normalizeKey(hotkey.key);
  const keyLabel = KEY_LABELS[key] ?? key;
  if (isMac) {
    // Reihenfolge wie unter macOS üblich: ⌃⌥⇧⌘.
    const macOrder = ['Ctrl', 'Alt', 'Shift', 'Mod', 'Meta'];
    const symbols = macOrder.filter((name) => modifiers.includes(name));
    return symbols.map((name) => MAC_MODIFIERS[name]).join('') + keyLabel;
  }
  return [...modifiers.map((name) => MODIFIER_LABELS[name] ?? name), keyLabel].join('+');
}
