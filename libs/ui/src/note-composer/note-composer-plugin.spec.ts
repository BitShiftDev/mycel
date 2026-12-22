import type { EnvironmentInjector } from '@angular/core';
import {
  DisposableGroup,
  extractMetadata,
  MARKDOWN_VIEW_TYPE,
  MarkdownView,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { leafMenuItems } from '../workspace/leaf-menu-items';
import {
  EXTRACT_HEADING_COMMAND,
  EXTRACT_SELECTION_COMMAND,
  MERGE_NOTE_COMMAND,
  noteComposerPlugin,
} from './note-composer-plugin';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const config = new VaultConfig(adapter);
  await config.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const statusBarEl = document.createElement('div');
  const workbench = new Workbench({
    document,
    vault: adapter,
    config,
    ribbonEl: document.createElement('div'),
    statusBarEl,
    isMac: false,
  });
  workbench.views.register(
    MARKDOWN_VIEW_TYPE,
    (leaf) => new MarkdownView(leaf, vault, { extensions: workbench.editorExtensions }),
  );
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const disposables = new DisposableGroup();
  disposables.add(workbench.keymap.attach(document));
  noteComposerPlugin.load({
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
  disposables.add(workbench.activeEditor.connect(workspace));
  document.body.append(workspace.getLeaf().containerEl);
  await noteComposerPlugin.onLayoutReady?.(workspace);
  const open = async (path: string) => {
    const view = (await workspace.openFile(path)).view;
    if (!(view instanceof MarkdownView)) throw new Error('Keine MarkdownView');
    return view;
  };
  const status = () => statusBarEl.querySelector<HTMLButtonElement>('.plugin-note-composer')!;
  const enabled = (id: string) => workbench.commands.get(id)?.isEnabled?.();
  return { vault, workbench, workspace, disposables, open, status, enabled };
}

/** Der Dialog wird beim ersten Mal nachgeladen. */
const promptInput = () =>
  vi.waitFor(() => {
    const input = document.querySelector<HTMLInputElement>('.prompt-input');
    if (!input) throw new Error('Kein Dialog');
    return input;
  });
const suggestions = () => [...document.querySelectorAll<HTMLElement>('.prompt .suggestion-item')];

async function choose(label: string) {
  await vi.waitFor(() => expect(suggestions().map((el) => el.textContent)).toContain(label));
  suggestions()
    .find((el) => el.textContent === label)!
    .click();
}

describe('noteComposerPlugin', () => {
  it('führt die aktive Notiz mit einer anderen zusammen und nimmt es zurück', async () => {
    const { vault, workbench, workspace, disposables, open } = await setup({
      'A.md': 'aus A',
      'B.md': 'aus B',
    });
    await open('A.md');
    expect(leafMenuItems(workbench, workspace.activeLeaf!).map((item) => item.title)).toEqual([
      'Mit anderer Notiz zusammenführen …',
    ]);
    expect(workbench.commands.execute(MERGE_NOTE_COMMAND)).toBe(true);
    await choose('B');
    await vi.waitFor(() => expect(vault.getFile('A.md')).toBeNull());
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe('B.md'));
    await vi.waitFor(() => expect(document.querySelector('.notice-action')).not.toBeNull());
    expect(await vault.adapter.read('B.md')).toBe('aus B\n\naus A\n');

    document.querySelector<HTMLButtonElement>('.notice-action')!.click();
    await vi.waitFor(() => expect(vault.getFile('A.md')).not.toBeNull());
    expect(await vault.adapter.read('B.md')).toBe('aus B');
    await workspace.dispose();
    disposables.dispose();
  });

  it('zeigt bei einer Auswahl den Knopf in der Statusleiste und lagert sie aus', async () => {
    const { vault, workspace, disposables, open, status, enabled } = await setup({
      'A.md': 'vorn mitte hinten',
    });
    const view = await open('A.md');
    expect(status().hidden).toBe(true);
    expect(enabled(EXTRACT_SELECTION_COMMAND)).toBe(false);
    await vi.waitFor(() => {
      view.editorView.dispatch({ selection: { anchor: 0 } });
      view.editorView.dispatch({ selection: { anchor: 5, head: 10 } });
      expect(status().hidden).toBe(false);
    });
    status().click();
    const input = await promptInput();
    input.value = 'Mitte';
    input.dispatchEvent(new Event('input'));
    await choose('Neue Notiz „Mitte“ anlegen');
    await vi.waitFor(() => expect(view.getViewData()).toBe('vorn [[Mitte]] hinten'));
    expect(await vault.adapter.read('Mitte.md')).toBe('mitte\n');
    await workspace.dispose();
    disposables.dispose();
  });

  it('schlägt beim Abschnitt die Überschrift als Namen vor', async () => {
    const { vault, workbench, workspace, disposables, open, enabled } = await setup({
      'A.md': 'Text\n\n## Plan\nSchritte\n',
    });
    const view = await open('A.md');
    expect(enabled(EXTRACT_HEADING_COMMAND)).toBe(false);
    view.editorView.dispatch({ selection: { anchor: view.getViewData().indexOf('Schritte') } });
    expect(workbench.commands.execute(EXTRACT_HEADING_COMMAND)).toBe(true);
    expect((await promptInput()).value).toBe('Plan');
    await choose('Neue Notiz „Plan“ anlegen');
    await vi.waitFor(() => expect(view.getViewData()).toBe('Text\n\n[[Plan]]\n'));
    expect(await vault.adapter.read('Plan.md')).toBe('## Plan\nSchritte\n');
    await workspace.dispose();
    disposables.dispose();
  });
});
