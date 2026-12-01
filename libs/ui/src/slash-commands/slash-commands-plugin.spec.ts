import type { EnvironmentInjector } from '@angular/core';
import {
  DisposableGroup,
  MARKDOWN_VIEW_TYPE,
  MarkdownView,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { findSlashTrigger, slashCommandsPlugin } from './slash-commands-plugin';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

async function setup() {
  const adapter = new MemoryVaultAdapter({ 'Notiz.md': '' });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, { parser: { parse: async () => ({}) } });
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  // Wie markdownEditorPlugin, ohne Leseansicht.
  workbench.views.register(
    MARKDOWN_VIEW_TYPE,
    (leaf) => new MarkdownView(leaf, vault, { suggests: workbench.editorSuggests }),
  );
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const disposables = new DisposableGroup();
  slashCommandsPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: {} as EnvironmentInjector,
    disposables,
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  document.body.append(workspace.getLeaf().containerEl);
  const leaf = await workspace.openFile('Notiz.md');
  const cm = (leaf.view as MarkdownView).editorView;
  const detach = workbench.keymap.attach(document);
  disposables.add(detach);

  const type = (insert: string) => {
    const head = cm.state.selection.main.head;
    cm.dispatch({
      changes: { from: head, insert },
      selection: { anchor: head + insert.length },
      userEvent: 'input.type',
    });
  };
  const press = (key: string) =>
    cm.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  const titles = () =>
    [...document.querySelectorAll('.suggestion-container .suggestion-title')].map(
      (el) => el.textContent,
    );
  return { workbench, disposables, cm, type, press, titles };
}

describe('findSlashTrigger', () => {
  it('löst am Zeilenanfang und nach Leerraum aus', () => {
    expect(findSlashTrigger('/')).toEqual({ offset: 0, query: '' });
    expect(findSlashTrigger('Text /tab')).toEqual({ offset: 5, query: 'tab' });
    expect(findSlashTrigger('- [ ] /neuer tab')).toEqual({ offset: 6, query: 'neuer tab' });
  });

  it('übergeht Schrägstriche in Wörtern, Pfaden und vor Leerraum', () => {
    expect(findSlashTrigger('und/oder')).toBeNull();
    expect(findSlashTrigger('https://example.org')).toBeNull();
    expect(findSlashTrigger('/usr/bin')).toBeNull();
    expect(findSlashTrigger('/ ')).toBeNull();
  });
});

describe('slashCommandsPlugin', () => {
  it('zeigt die ausführbaren Befehle, unscharf gefiltert, mit Kürzeln', async () => {
    const { workbench, type, titles } = await setup();
    workbench.commands.register({ id: 'a', name: 'Rechts teilen', run: () => undefined });
    workbench.commands.register({
      id: 'b',
      name: 'Tab schließen',
      hotkeys: [{ modifiers: ['Mod'], key: 'W' }],
      run: () => undefined,
    });
    workbench.commands.register({
      id: 'c',
      name: 'Versteckt',
      isEnabled: () => false,
      run: () => undefined,
    });

    type('/');
    expect(titles()).toEqual(['Rechts teilen', 'Tab schließen']);
    expect(document.querySelector('.suggestion-hotkey')?.textContent).toBe('Strg+W');
    expect(document.querySelector('.suggestion-container .prompt-instructions')).not.toBeNull();

    type('tsch');
    expect(titles()).toEqual(['Tab schließen']);
    expect(document.querySelector('.suggestion-highlight')).not.toBeNull();
  });

  it('löscht /abfrage und führt den gewählten Befehl aus', async () => {
    const { workbench, cm, type, press, titles } = await setup();
    const run = vi.fn(() => cm.state.doc.toString());
    workbench.commands.register({ id: 'teilen', name: 'Rechts teilen', run });

    type('Text /rech');
    press('Enter');
    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.results[0]?.value).toBe('Text ');
    expect(cm.state.doc.toString()).toBe('Text ');
    expect(titles()).toEqual([]);
  });

  it('meldet sich beim Schließen des Vaults ab', async () => {
    const { workbench, disposables, type, titles } = await setup();
    workbench.commands.register({ id: 'a', name: 'Befehl', run: () => undefined });
    type('/');
    expect(titles()).toEqual(['Befehl']);

    disposables.dispose();
    expect(titles()).toEqual([]);
    expect(workbench.editorSuggests.providers()).toEqual([]);
  });
});
