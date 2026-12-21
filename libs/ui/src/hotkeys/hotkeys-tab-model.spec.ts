import { CommandRegistry, type Hotkey } from '@mycel/api-v2';
import { describe, expect, it } from 'vitest';
import {
  checkHotkey,
  describeEntry,
  hasHotkey,
  hotkeyFromEvent,
  hotkeyEntries,
  matchesFilter,
  matchesQuery,
  withHotkey,
} from './hotkeys-tab-model';

const ctrlB: Hotkey = { modifiers: ['Mod'], key: 'B' };
const altK: Hotkey = { modifiers: ['Alt'], key: 'K' };

function registry(): CommandRegistry {
  const commands = new CommandRegistry();
  commands.register({ id: 'editor:bold', name: 'Fett', hotkeys: [ctrlB], run: () => {} });
  commands.register({ id: 'kanban:open', name: 'Kanban: Brett öffnen', run: () => {} });
  commands.register({ id: 'app:open', name: 'Ablage öffnen', run: () => {} });
  return commands;
}

describe('hotkeyEntries', () => {
  it('sortiert nach Namen und findet Doppelbelegungen samt Namen', () => {
    const commands = registry();
    commands.setCustomHotkeys(new Map([['kanban:open', [ctrlB, altK]]]));
    const entries = hotkeyEntries(commands, false);
    expect(entries.map((entry) => entry.name)).toEqual([
      'Ablage öffnen',
      'Fett',
      'Kanban: Brett öffnen',
    ]);
    const kanban = entries[2]!;
    expect(kanban.custom).toBe(true);
    expect([...kanban.conflicts]).toEqual([['Mod+B', ['Fett']]]);
    expect(describeEntry(kanban, false)).toBe(
      'Selbst festgelegt. Strg+B ist auch bei „Fett“ belegt.',
    );
    expect(matchesFilter(kanban, 'conflict')).toBe(true);
    expect(matchesFilter(entries[0]!, 'assigned')).toBe(false);
  });

  it('nennt die Vorgabe, wenn der Nutzer sie geändert hat', () => {
    const commands = registry();
    commands.setCustomHotkeys(new Map([['editor:bold', [altK]]]));
    const bold = hotkeyEntries(commands, false).find((entry) => entry.id === 'editor:bold')!;
    expect(describeEntry(bold, false)).toBe('Selbst festgelegt; Vorgabe: Strg+B.');
    commands.setCustomHotkeys(new Map([['editor:bold', [ctrlB]]]));
    const same = hotkeyEntries(commands, false).find((entry) => entry.id === 'editor:bold')!;
    expect(describeEntry(same, false)).toBe('');
  });
});

describe('Suche', () => {
  const [ablage, fett, kanban] = hotkeyEntries(registry(), false);

  it('findet Wörter in Name und ID und angezeigte Kürzel', () => {
    expect(matchesQuery(kanban!, 'brett kanban', false)).toBe(true);
    expect(matchesQuery(ablage!, 'app:', false)).toBe(true);
    expect(matchesQuery(fett!, 'strg + b', false)).toBe(true);
    expect(matchesQuery(fett!, 'alt', false)).toBe(false);
    expect(hasHotkey(fett!, { modifiers: ['Ctrl'], key: 'b' }, false)).toBe(true);
  });
});

describe('checkHotkey', () => {
  it('verlangt Strg, Alt oder ⌘, außer bei Funktionstasten', () => {
    expect(checkHotkey(ctrlB, false)).toBeNull();
    expect(checkHotkey({ modifiers: [], key: 'F5' }, false)).toBeNull();
    expect(checkHotkey({ modifiers: ['Shift'], key: 'B' }, false)).toMatch(/Strg oder Alt/);
    expect(checkHotkey({ modifiers: [], key: 'Enter' }, true)).toMatch(/⌘, ⌃ oder ⌥/);
  });

  it('nimmt ein vorhandenes Kürzel nicht doppelt auf', () => {
    const list = [ctrlB];
    expect(withHotkey(list, { modifiers: ['Ctrl'], key: 'b' }, false)).toBe(list);
    expect(withHotkey(list, altK, false)).toEqual([ctrlB, altK]);
  });
});

describe('hotkeyFromEvent', () => {
  const keydown = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);

  it('macht aus einem Tastendruck ein Kürzel, nicht aus Modifikatoren allein', () => {
    expect(hotkeyFromEvent(keydown({ key: 'Control', ctrlKey: true }), false)).toBeNull();
    expect(
      hotkeyFromEvent(keydown({ key: '!', code: 'Digit1', ctrlKey: true, shiftKey: true }), false),
    ).toEqual({ modifiers: ['Mod', 'Shift'], key: '1' });
    expect(hotkeyFromEvent(keydown({ key: 'k', code: 'KeyK', metaKey: true }), true)).toEqual({
      modifiers: ['Mod'],
      key: 'K',
    });
    expect(hotkeyFromEvent(keydown({ key: 'F5', code: 'F5' }), false)).toEqual({
      modifiers: [],
      key: 'F5',
    });
  });
});
