// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { CommandRegistry } from '../commands/command-registry';
import { formatHotkey, hotkeyId, keyContextOf } from './hotkey';
import { Keymap } from './keymap';
import { Scope } from './scope';

function keydown(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
}

describe('Tastenkürzel', () => {
  it('liest Buchstaben aus dem Tastencode, unabhängig von Alt und Belegung', () => {
    const context = keyContextOf(keydown({ key: 'π', code: 'KeyP', altKey: true }), true);
    expect(context).toEqual({ modifiers: 'Alt', key: 'π', vkey: 'P' });
  });

  it('bildet Ctrl außerhalb von macOS und Meta unter macOS auf Mod ab', () => {
    expect(keyContextOf(keydown({ key: 'p', ctrlKey: true }), false).modifiers).toBe('Mod');
    expect(keyContextOf(keydown({ key: 'p', ctrlKey: true }), true).modifiers).toBe('Ctrl');
    expect(keyContextOf(keydown({ key: 'p', metaKey: true, shiftKey: true }), true).modifiers).toBe(
      'Mod,Shift',
    );
    expect(hotkeyId({ modifiers: ['Shift', 'Ctrl'], key: 'p' }, false)).toBe('Mod,Shift+P');
  });

  it('zeigt Kürzel je Plattform an', () => {
    const hotkey = { modifiers: ['Mod', 'Shift'] as const, key: 'p' };
    expect(formatHotkey(hotkey, false)).toBe('Strg+Umschalt+P');
    expect(formatHotkey(hotkey, true)).toBe('⇧⌘P');
    expect(formatHotkey({ modifiers: [], key: 'Enter' }, false)).toBe('↵');
  });
});

describe('Keymap', () => {
  it('führt Befehle über ihr Kürzel aus und verhindert die Standardaktion', () => {
    const commands = new CommandRegistry();
    const run = vi.fn();
    commands.register({ id: 'a', name: 'A', hotkeys: [{ modifiers: ['Mod'], key: 'P' }], run });
    const keymap = new Keymap({ commands, isMac: false });

    const event = keydown({ key: 'p', code: 'KeyP', ctrlKey: true });
    expect(keymap.handleKeydown(event)).toBe(true);
    expect(run).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
    expect(keymap.handleKeydown(keydown({ key: 'p', code: 'KeyP' }))).toBe(false);
  });

  it('lässt nicht ausführbare Befehle und behandelte Ereignisse durch', () => {
    const commands = new CommandRegistry();
    const run = vi.fn();
    commands.register({
      id: 'a',
      name: 'A',
      hotkeys: [{ modifiers: ['Mod'], key: 'P' }],
      isEnabled: () => false,
      run,
    });
    const keymap = new Keymap({ commands, isMac: false });
    expect(keymap.handleKeydown(keydown({ key: 'p', ctrlKey: true }))).toBe(false);

    const handled = keydown({ key: 'p', ctrlKey: true });
    handled.preventDefault();
    expect(keymap.handleKeydown(handled)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it('gibt dem obersten Bereich Vorrang und reicht Unbehandeltes an die Eltern', () => {
    const keymap = new Keymap({ isMac: false });
    const calls: string[] = [];
    keymap.rootScope.register([], 'Escape', () => calls.push('root'));
    const child = new Scope(keymap.rootScope);
    child.register([], 'Enter', () => {
      calls.push('child');
      return false;
    });
    keymap.pushScope(child);

    const enter = keydown({ key: 'Enter' });
    keymap.handleKeydown(enter);
    keymap.handleKeydown(keydown({ key: 'Escape' }));
    expect(calls).toEqual(['child', 'root']);
    expect(enter.defaultPrevented).toBe(true);

    keymap.popScope(child);
    expect(keymap.activeScope).toBe(keymap.rootScope);
  });

  it('sperrt die Kürzel der Befehle in einem Bereich ohne Eltern', () => {
    const commands = new CommandRegistry();
    const run = vi.fn();
    commands.register({ id: 'a', name: 'A', hotkeys: [{ modifiers: ['Mod'], key: 'P' }], run });
    const keymap = new Keymap({ commands, isMac: false });
    keymap.pushScope(new Scope());
    keymap.handleKeydown(keydown({ key: 'p', ctrlKey: true }));
    expect(run).not.toHaveBeenCalled();
  });

  it('prüft Listener mit Taste vor solchen ohne und spätere vor früheren', () => {
    const scope = new Scope();
    const calls: string[] = [];
    scope.register(null, null, () => calls.push('alle'));
    scope.register([], 'Enter', () => calls.push('erst'));
    const later = scope.register([], 'Enter', () => calls.push('später'));
    const keymap = new Keymap({ isMac: false });
    keymap.pushScope(scope);

    keymap.handleKeydown(keydown({ key: 'Enter' }));
    scope.unregister(later);
    keymap.handleKeydown(keydown({ key: 'Enter' }));
    keymap.handleKeydown(keydown({ key: 'x' }));
    expect(calls).toEqual(['später', 'erst', 'alle']);
    expect(later).toMatchObject({ scope, modifiers: '', key: 'Enter' });
  });

  it('übersetzt Klicks und Tastendrücke in die Art, wie etwas geöffnet wird', () => {
    expect(Keymap.isModEvent(null)).toBe(false);
    expect(Keymap.isModEvent(new MouseEvent('click', { ctrlKey: true }))).toBe('tab');
    expect(Keymap.isModEvent(new MouseEvent('auxclick', { button: 1 }))).toBe('tab');
    expect(Keymap.isModEvent(keydown({ key: 'Enter', ctrlKey: true, altKey: true }))).toBe('split');
    expect(
      Keymap.isModEvent(keydown({ key: 'Enter', ctrlKey: true, altKey: true, shiftKey: true })),
    ).toBe('window');
  });

  it('lauscht auf einem Dokument, bis die Anmeldung freigegeben wird', () => {
    const commands = new CommandRegistry();
    const run = vi.fn();
    commands.register({ id: 'a', name: 'A', hotkeys: [{ modifiers: ['Mod'], key: 'O' }], run });
    const keymap = new Keymap({ commands, isMac: false });
    const registration = keymap.attach(document);
    document.body.dispatchEvent(keydown({ key: 'o', ctrlKey: true }));
    registration.dispose();
    document.body.dispatchEvent(keydown({ key: 'o', ctrlKey: true }));
    expect(run).toHaveBeenCalledOnce();
  });

  it('gibt Tasten einzeln an einen Bereich und übergeht sie danach', () => {
    const commands = new CommandRegistry();
    const run = vi.fn();
    commands.register({
      id: 'enter',
      name: 'Eingabe',
      hotkeys: [{ modifiers: [], key: 'Enter' }],
      run,
    });
    const keymap = new Keymap({ commands, isMac: false });
    const scope = new Scope(keymap.rootScope);
    const choose = vi.fn(() => false);
    const pass = vi.fn(() => true);
    scope.register([], 'Enter', choose);
    scope.register([], 'Tab', pass);

    const enter = keydown({ key: 'Enter' });
    expect(keymap.handleScopeKey(scope, enter)).toBe(true);
    expect(enter.defaultPrevented).toBe(true);

    const tab = keydown({ key: 'Tab' });
    expect(keymap.handleScopeKey(scope, tab)).toBe(false);
    expect(keymap.handleKeydown(tab)).toBe(true);
    expect(pass).toHaveBeenCalledOnce();

    const other = keydown({ key: 'Enter', shiftKey: true });
    expect(keymap.handleScopeKey(scope, other)).toBe(false);
    expect(choose).toHaveBeenCalledOnce();
    expect(run).not.toHaveBeenCalled();
  });
});
