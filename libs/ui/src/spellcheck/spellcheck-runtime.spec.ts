import type { EnvironmentInjector } from '@angular/core';
import {
  DisposableGroup,
  markdownEditingExtensions,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  Workbench,
} from '@mycel/api-v2';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chromiumState, fakeControl } from './fake-control.testing';
import { SPELLCHECK_BRIDGE, type SpellcheckBridge } from './spellcheck-bridge';
import { spellcheckPlugin } from './spellcheck-plugin';
import { SPELLCHECK_TAB_ID, TOGGLE_SPELLCHECK_COMMAND } from './spellcheck-runtime';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { SpellcheckState } from '@mycel/core';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

async function boot(initial: SpellcheckState = chromiumState()) {
  const main = fakeControl(initial);
  const bridge: SpellcheckBridge = { control: async () => main.control };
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
  spellcheckPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache: new MetadataCache(vault, { parser: { parse: async () => ({}) } }),
    search: null,
    injector: {
      get: (token: unknown) => (token === SPELLCHECK_BRIDGE ? bridge : undefined),
    } as unknown as EnvironmentInjector,
    disposables,
  });
  await vi.waitFor(() => expect(main.control.status).toHaveBeenCalled());
  await vi.waitFor(() =>
    expect(workbench.commands.get(TOGGLE_SPELLCHECK_COMMAND)).not.toBeUndefined(),
  );
  return { main, workbench, disposables };
}

/** Wert von `spellcheck` am Inhalt des Editors, den Chromium liest. */
function spellcheckOf(view: EditorView): boolean {
  return view.contentDOM.getAttribute('spellcheck') === 'true';
}

function editor(): EditorView {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: 'Text', extensions: markdownEditingExtensions() }),
  });
  return view;
}

describe('Verwaltung der Rechtschreibung', () => {
  it('legt offene Editoren nach dem Stand des Main-Prozesses um', async () => {
    const view = editor();
    await boot(chromiumState({ enabled: false }));
    await vi.waitFor(() => expect(spellcheckOf(view)).toBe(false));
    view.destroy();
  });

  it('schaltet mit dem Befehl um und meldet es', async () => {
    const view = editor();
    const { workbench, main } = await boot(chromiumState({ enabled: true }));
    workbench.commands.execute(TOGGLE_SPELLCHECK_COMMAND);
    await vi.waitFor(() => expect(main.control.setEnabled).toHaveBeenCalledWith(false));
    await vi.waitFor(() => expect(spellcheckOf(view)).toBe(false));
    await vi.waitFor(() =>
      expect(document.querySelector('.notice')?.textContent).toBe(
        'Rechtschreibprüfung ist ausgeschaltet.',
      ),
    );
    workbench.commands.execute(TOGGLE_SPELLCHECK_COMMAND);
    await vi.waitFor(() => expect(spellcheckOf(view)).toBe(true));
    view.destroy();
  });

  it('meldet einen Fehler beim Umschalten in Klartext', async () => {
    const { workbench, main } = await boot();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(main.control.setEnabled).mockRejectedValue(
      new Error('Angabe zum Einschalten fehlt.'),
    );
    workbench.commands.execute(TOGGLE_SPELLCHECK_COMMAND);
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(
        'Die Rechtschreibprüfung ließ sich nicht umschalten: Angabe zum Einschalten fehlt.',
      ),
    );
  });

  it('bietet im Kontextmenü „Einschalten“ an und schaltet damit ein', async () => {
    const view = editor();
    const { workbench, main } = await boot(chromiumState({ enabled: false }));
    await vi.waitFor(() => expect(spellcheckOf(view)).toBe(false));
    const menu = workbench.editorContextMenu as unknown as {
      spell: { enable?(document: Document): Promise<void> } | null;
    };
    await menu.spell?.enable?.(document);
    expect(main.control.setEnabled).toHaveBeenCalledWith(true);
    expect(spellcheckOf(view)).toBe(true);
    expect(document.querySelector('.notice')?.textContent).toBe(
      'Rechtschreibprüfung ist eingeschaltet.',
    );
    view.destroy();
  });

  it('meldet einen Fehler beim Einschalten aus dem Menü', async () => {
    const { workbench, main } = await boot(chromiumState({ enabled: false }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(main.control.setEnabled).mockRejectedValue(new Error('Keine Verbindung.'));
    const menu = workbench.editorContextMenu as unknown as {
      spell: { enable?(document: Document): Promise<void> } | null;
    };
    await menu.spell?.enable?.(document);
    expect(document.body.textContent).toContain(
      'Die Rechtschreibprüfung ließ sich nicht einschalten: Keine Verbindung.',
    );
  });

  it('zeigt den Tab erst beim Öffnen und zeichnet dann den Inhalt', async () => {
    const { workbench } = await boot();
    const tab = workbench.settingTabs.get(SPELLCHECK_TAB_ID)!;
    expect(tab.containerEl.childElementCount).toBe(0);
    tab.display();
    await vi.waitFor(() => expect(tab.containerEl.textContent).toContain('Rechtschreibung prüfen'));
    tab.hide();
    expect(tab.containerEl.childElementCount).toBe(0);
  });

  it('zeichnet nichts mehr, wenn der Tab schon wieder zu ist', async () => {
    const { workbench } = await boot();
    const tab = workbench.settingTabs.get(SPELLCHECK_TAB_ID)!;
    tab.display();
    tab.hide();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(tab.containerEl.childElementCount).toBe(0);
  });

  it('räumt beim Schließen des Vaults auf', async () => {
    const { workbench, disposables, main } = await boot();
    disposables.dispose();
    expect(workbench.commands.get(TOGGLE_SPELLCHECK_COMMAND)).toBeUndefined();
    expect(workbench.settingTabs.get(SPELLCHECK_TAB_ID)).toBeUndefined();
    expect(main.unsubscribe).toHaveBeenCalled();
  });
});
