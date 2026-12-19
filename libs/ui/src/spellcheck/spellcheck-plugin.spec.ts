import type { EnvironmentInjector } from '@angular/core';
import {
  DisposableGroup,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  Workbench,
} from '@mycel/api-v2';
import type { SpellContextMenuRequest } from '@mycel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeControl } from './fake-control.testing';
import { SPELLCHECK_BRIDGE, type SpellcheckBridge } from './spellcheck-bridge';
import { spellcheckPlugin } from './spellcheck-plugin';
import { SPELLCHECK_TAB_ID, TOGGLE_SPELLCHECK_COMMAND } from './spellcheck-runtime';

afterEach(() => document.body.replaceChildren());

const REQUEST: SpellContextMenuRequest = {
  misspelledWord: 'Tesstwort',
  suggestions: ['Testwort'],
  editable: true,
  spellcheckEnabled: true,
};

function fakeBridge() {
  const main = fakeControl();
  const bridge: SpellcheckBridge = { control: vi.fn(async () => main.control) };
  return { bridge, main };
}

async function load(bridge: SpellcheckBridge | null) {
  const adapter = new MemoryVaultAdapter({});
  const vault = new Vault(adapter);
  await vault.load();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  const disposables = new DisposableGroup();
  const injector = {
    get: (token: unknown) => (token === SPELLCHECK_BRIDGE ? bridge : undefined),
  } as unknown as EnvironmentInjector;
  spellcheckPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache: new MetadataCache(vault, { parser: { parse: async () => ({}) } }),
    search: null,
    injector,
    disposables,
  });
  return { workbench, disposables };
}

/** Die Wörterbuch-Funktion des Menüs; sie steht erst, wenn die Verwaltung nachgeladen hat. */
async function spellActions(workbench: Workbench) {
  const menu = workbench.editorContextMenu as unknown as {
    spell: {
      addWord(word: string, document: Document): Promise<void>;
      enable?(document: Document): Promise<void>;
    } | null;
  };
  await vi.waitFor(() => expect(menu.spell).not.toBeNull());
  return menu.spell!;
}

describe('spellcheckPlugin', () => {
  it('reicht Meldungen des Main-Prozesses an das Editor-Menü', async () => {
    const { bridge, main } = fakeBridge();
    const { workbench } = await load(bridge);
    const request = vi.spyOn(workbench.editorContextMenu, 'request').mockResolvedValue(true);
    await vi.waitFor(() => expect(main.control.onContextMenu).toHaveBeenCalled());
    main.emitContextMenu(REQUEST);
    expect(request).toHaveBeenCalledWith(REQUEST);
  });

  it('meldet sich beim Schließen des Vaults ab', async () => {
    const { bridge, main } = fakeBridge();
    const { disposables, workbench } = await load(bridge);
    await spellActions(workbench);
    disposables.dispose();
    expect(main.unsubscribeMenu).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(main.unsubscribe).toHaveBeenCalledOnce());
  });

  it('tut ohne Brücke nichts, etwa im Browser', async () => {
    const { workbench } = await load(null);
    const { spell } = workbench.editorContextMenu as unknown as { spell: unknown };
    expect(spell).toBeNull();
    expect(workbench.commands.get(TOGGLE_SPELLCHECK_COMMAND)).toBeUndefined();
  });

  it('lädt die Verwaltung nach: Befehl, Tab und Wörterbuch kommen erst danach', async () => {
    const { bridge } = fakeBridge();
    const { workbench } = await load(bridge);
    // Gleich nach dem Laden steht nur der Rechtsklick, der Rest ist ein Chunk, der nachlädt.
    expect(workbench.commands.get(TOGGLE_SPELLCHECK_COMMAND)).toBeUndefined();
    await vi.waitFor(() =>
      expect(workbench.commands.get(TOGGLE_SPELLCHECK_COMMAND)).not.toBeUndefined(),
    );
    const tab = workbench.settingTabs.get(SPELLCHECK_TAB_ID);
    expect(tab?.name).toBe('Rechtschreibung');
    expect(tab?.group).toBe('app');
  });

  it('nimmt ein Wort auf, meldet es und nimmt es auf „Rückgängig“ wieder heraus', async () => {
    const { bridge, main } = fakeBridge();
    const { workbench } = await load(bridge);
    const spell = await spellActions(workbench);
    await spell.addWord('Tesstwort', document);

    expect(main.control.addWord).toHaveBeenCalledWith('Tesstwort');
    const notice = document.querySelector('.notice');
    expect(notice?.textContent).toContain('„Tesstwort“ steht jetzt im Wörterbuch.');
    notice?.querySelector<HTMLButtonElement>('.notice-action')?.click();
    expect(main.control.removeWord).toHaveBeenCalledWith('Tesstwort');
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('ist wieder aus dem Wörterbuch entfernt'),
    );
  });

  it('nennt den Grund, wenn das Wort nicht aufgenommen wurde', async () => {
    const { bridge, main } = fakeBridge();
    vi.mocked(main.control.addWord).mockRejectedValue(
      new Error('Das ist kein Wort für das eigene Wörterbuch.'),
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { workbench } = await load(bridge);
    const spell = await spellActions(workbench);
    await spell.addWord('x y', document);
    expect(document.body.textContent).toContain(
      'Das Wort ließ sich nicht ins Wörterbuch aufnehmen',
    );
    expect(document.body.textContent).toContain('kein Wort für das eigene Wörterbuch');
  });
});
