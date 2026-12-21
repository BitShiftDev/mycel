// @vitest-environment jsdom
import { Workbench } from '@mycel/api-v2';
import { MemoryVaultAdapter, VaultConfig } from '@mycel/core';
import { describe, expect, it } from 'vitest';
import { HotkeyManager } from './hotkey-manager';

const ctrlB = { modifiers: ['Mod' as const], key: 'B' };
const altK = { modifiers: ['Alt' as const], key: 'K' };

async function setup(files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter(files);
  const config = new VaultConfig(adapter);
  await config.load();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    config,
    isMac: false,
  });
  workbench.commands.register({ id: 'a:fett', name: 'Fett', hotkeys: [ctrlB], run: () => {} });
  workbench.commands.register({ id: 'a:link', name: 'Link', run: () => {} });
  return { adapter, config, workbench, manager: new HotkeyManager(workbench) };
}

describe('HotkeyManager', () => {
  it('liest eigene Kürzel aus hotkeys.json und zeigt das wirksame an', async () => {
    const { manager } = await setup({
      '.obsidian/hotkeys.json': JSON.stringify({ 'a:link': [altK], 'a:fett': [] }),
    });
    expect(manager.customKeys).toEqual({ 'a:link': [altK], 'a:fett': [] });
    expect(manager.getHotkeys('a:link')).toEqual([altK]);
    expect(manager.getHotkeys('fehlt')).toBeUndefined();
    expect(manager.getDefaultHotkeys('a:fett')).toEqual([ctrlB]);
    expect(manager.getDefaultHotkeys('a:link')).toBeUndefined();
    expect(manager.printHotkeyForCommand('a:link')).toBe('Alt+K');
    expect(manager.printHotkeyForCommand('a:fett')).toBe('');
  });

  it('wirkt sofort, schreibt aber erst mit save() und nur nach .mycel', async () => {
    const { adapter, workbench, manager } = await setup({
      '.obsidian/hotkeys.json': JSON.stringify({ 'a:fett': [altK] }),
    });
    manager.setHotkeys('a:link', [ctrlB]);
    manager.removeHotkeys('a:fett');
    expect(workbench.commands.hotkeysOf('a:link')).toEqual([ctrlB]);
    expect(workbench.commands.hotkeysOf('a:fett')).toEqual([ctrlB]);
    expect(await adapter.stat('.mycel/hotkeys.json')).toBeNull();

    await manager.save();
    expect(JSON.parse(await adapter.read('.mycel/hotkeys.json'))).toEqual({
      'a:link': [ctrlB],
      'a:fett': null,
    });
    expect(JSON.parse(await adapter.read('.obsidian/hotkeys.json'))).toEqual({ 'a:fett': [altK] });
  });

  it('nimmt Vorgaben von Plugins an und sammelt alle Kürzel beim Backen', async () => {
    const { manager } = await setup();
    manager.addDefaultHotkeys('a:link', [altK]);
    manager.bake();
    expect(manager.baked).toBe(true);
    expect(manager.bakedIds).toEqual(['a:fett', 'a:link']);
    expect(manager.bakedHotkeys).toEqual([ctrlB, altK]);
    expect(Object.keys(manager.defaultKeys)).toEqual(['a:fett', 'a:link']);

    manager.removeDefaultHotkeys('a:link');
    expect(manager.baked).toBe(false);
    expect(manager.getDefaultHotkeys('a:link')).toBeUndefined();
    // Zuweisen wirft nicht (Terminal ersetzt den Wert kurz).
    manager.defaultKeys = {};
    expect(manager.getDefaultHotkeys('a:fett')).toEqual([ctrlB]);
  });
});
