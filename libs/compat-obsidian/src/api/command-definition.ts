import type { CommandDefinition, Hotkey, Modifier } from '@mycel/api-v2';
import { activeEditingView } from '../editor/editor-integration';
import type { App } from './app';
import type { Command } from './plugin';

/**
 * Bildet einen Obsidian-Befehl auf API v2 ab. Es gilt der erste vorhandene Callback in der
 * Reihenfolge aus `obsidian.d.ts`: `editorCheckCallback`, `editorCallback`, `checkCallback`,
 * `callback`. Editor-Befehle sind nur ausführbar, solange der aktive Tab eine Notiz bearbeitet.
 */
export function toCommandDefinition(command: Command, app: App): CommandDefinition {
  const { id, name, icon, callback, checkCallback, editorCallback, editorCheckCallback } = command;
  const hotkeys = validHotkeys(command.hotkeys);
  const base = {
    id,
    name,
    ...(icon === undefined ? {} : { icon }),
    ...(hotkeys.length === 0 ? {} : { hotkeys }),
  };

  if (editorCheckCallback) {
    return {
      ...base,
      isEnabled: () => {
        const view = activeEditingView(app);
        return view !== null && Boolean(editorCheckCallback(true, view.editor, view));
      },
      run: () => {
        const view = activeEditingView(app);
        if (view) editorCheckCallback(false, view.editor, view);
      },
    };
  }
  if (editorCallback) {
    return {
      ...base,
      isEnabled: () => activeEditingView(app) !== null,
      run: () => {
        const view = activeEditingView(app);
        if (view) editorCallback(view.editor, view);
      },
    };
  }
  if (checkCallback) {
    return {
      ...base,
      isEnabled: () => Boolean(checkCallback(true)),
      run: () => checkCallback(false),
    };
  }
  if (callback) return { ...base, run: () => callback() };
  return { ...base, isEnabled: () => false, run: () => undefined };
}

const MODIFIERS = new Set<string>(['Mod', 'Ctrl', 'Meta', 'Shift', 'Alt']);

/** Übernimmt nur wohlgeformte Kürzel; Plugins sind JavaScript, die Typen sind kein Schutz. */
function validHotkeys(hotkeys: unknown): Hotkey[] {
  if (!Array.isArray(hotkeys)) return [];
  return hotkeys.flatMap((hotkey: unknown): Hotkey[] => {
    if (typeof hotkey !== 'object' || hotkey === null) return [];
    const { modifiers, key } = hotkey as { modifiers?: unknown; key?: unknown };
    if (typeof key !== 'string' || key === '' || !Array.isArray(modifiers)) return [];
    if (!modifiers.every((modifier) => typeof modifier === 'string' && MODIFIERS.has(modifier))) {
      return [];
    }
    return [{ modifiers: [...(modifiers as Modifier[])], key }];
  });
}
