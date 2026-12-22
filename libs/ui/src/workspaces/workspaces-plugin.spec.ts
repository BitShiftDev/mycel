import type { EnvironmentInjector } from '@angular/core';
import {
  DisposableGroup,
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
import { savedTabCount } from './workspaces-modal';
import {
  LOAD_WORKSPACE_COMMAND,
  MANAGE_WORKSPACES_COMMAND,
  SAVE_WORKSPACE_COMMAND,
  workspacesPlugin,
} from './workspaces-plugin';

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
  const metadataCache = new MetadataCache(vault, { parser: { parse: async () => ({}) } });
  const statusBarEl = document.createElement('div');
  const workbench = new Workbench({
    document,
    vault: adapter,
    config,
    ribbonEl: document.createElement('div'),
    statusBarEl,
    isMac: false,
  });
  workbench.views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault));
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const disposables = new DisposableGroup();
  workspacesPlugin.load({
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
  await workspacesPlugin.onLayoutReady?.(workspace);
  const status = () => statusBarEl.querySelector<HTMLElement>('.plugin-workspaces')!;
  return { adapter, workbench, workspace, disposables, status };
}

const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`.mycel-workspaces [aria-label="${label}"]`)!;

/** Wartet auf den Dialog, der beim ersten Aufruf erst lädt. */
async function saveAs(name: string) {
  const input = await vi.waitFor(() => {
    const el = document.querySelector<HTMLInputElement>('.mycel-workspaces-new input');
    expect(el).not.toBeNull();
    return el!;
  });
  input.value = name;
  input.form!.requestSubmit();
}

describe('workspacesPlugin', () => {
  it('speichert die Anordnung, lädt sie wieder und nimmt das zurück', async () => {
    const { adapter, workbench, workspace, disposables, status } = await setup({
      'A.md': 'a',
      'B.md': 'b',
    });
    await workspace.openFile('A.md');
    expect(workbench.commands.get(LOAD_WORKSPACE_COMMAND)?.isEnabled?.()).toBe(false);
    // Ohne aktiven Arbeitsbereich fragt „Speichern“ im Dialog nach dem Namen.
    expect(workbench.commands.execute(SAVE_WORKSPACE_COMMAND)).toBe(true);
    await saveAs('Schreiben');
    expect(status().textContent).toBe('Schreiben');
    await vi.waitFor(async () =>
      expect(await adapter.read('.mycel/workspaces.json')).toContain('"Schreiben"'),
    );

    // Dieselben Aktionen bekommen Plugins über app.internalPlugins.
    expect(workbench.savedWorkspaces?.store.list().map(({ name }) => name)).toEqual(['Schreiben']);

    await workspace.openFile('B.md');
    button('Laden: Schreiben').click();
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe('A.md'));
    await vi.waitFor(() => expect(document.querySelector('.notice-action')).not.toBeNull());
    const actions = document.querySelectorAll<HTMLButtonElement>('.notice-action');
    actions[actions.length - 1]!.click();
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe('B.md'));
    await workspace.dispose();
    disposables.dispose();
    expect(workbench.savedWorkspaces).toBeNull();
  });

  it('benennt um und löscht mit Rückgängig', async () => {
    const { workbench, workspace, disposables, status } = await setup({});
    workbench.commands.execute(MANAGE_WORKSPACES_COMMAND);
    await saveAs('Eins');
    button('Umbenennen: Eins').click();
    const input = document.querySelector<HTMLInputElement>('[aria-label="Neuer Name für Eins"]')!;
    input.value = 'Zwei';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(status().textContent).toBe('Zwei');

    document.querySelectorAll('.notice-container').forEach((el) => el.remove());
    button('Löschen: Zwei').click();
    expect(document.querySelector('[data-workspace="Zwei"]')).toBeNull();
    expect(status().hidden).toBe(true);
    document.querySelector<HTMLButtonElement>('.notice-action')!.click();
    expect(document.querySelector('[data-workspace="Zwei"]')).not.toBeNull();
    expect(status().textContent).toBe('Zwei');
    await workspace.dispose();
    disposables.dispose();
  });
});

describe('savedTabCount', () => {
  it('zählt Tabs im Hauptbereich und in Fenstern', () => {
    const layout = WorkspaceLayout.create();
    layout.getLeaf('tab');
    layout.openWindow();
    expect(savedTabCount(layout.toJSON())).toBe(3);
  });
});
