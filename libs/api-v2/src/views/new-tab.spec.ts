// @vitest-environment jsdom
import { MemoryVaultAdapter, Vault, WorkspaceLayout } from '@mycel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandRegistry } from '../commands/command-registry';
import { Workspace } from '../workspace/workspace';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import { BaseView } from './view';
import { ViewRegistry } from './view-registry';
import { createNewTabContent } from './new-tab';

class NoteView extends BaseView {
  file = '';
  getViewType(): string {
    return 'markdown';
  }
  getDisplayText(): string {
    return this.file;
  }
  override getState(): Record<string, unknown> {
    return { file: this.file };
  }
  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    this.file = String(state['file'] ?? '');
  }
}

async function setup(files: Record<string, string> = {}, freshVault = false) {
  const vault = new Vault(new MemoryVaultAdapter(files));
  await vault.load();
  const views = new ViewRegistry();
  views.register('markdown', (leaf: WorkspaceLeaf) => new NoteView(leaf));
  views.registerExtensions(['md'], 'markdown');
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  const commands = new CommandRegistry();
  const switcher = vi.fn();
  commands.register({
    id: 'switcher:open',
    name: 'Datei suchen',
    hotkeys: [{ modifiers: ['Mod'], key: 'o' }],
    run: switcher,
  });
  const onError = vi.fn();
  workspace.setEmptyViewContent(
    createNewTabContent({
      vault,
      commands,
      isMac: false,
      onError,
      freshVault,
      actions: [
        { commandId: 'switcher:open', label: 'Datei suchen …' },
        { commandId: 'fehlt:noch', label: 'Gibt es nicht' },
      ],
    }),
  );
  const leaf = workspace.getLeaf();
  await leaf.setViewState({ type: 'empty' });
  document.body.append(leaf.containerEl);
  return { vault, workspace, leaf, switcher, onError };
}

function actions(leaf: WorkspaceLeaf): string[] {
  return [...leaf.containerEl.querySelectorAll('.empty-state-action')].map(
    (button) => button.textContent ?? '',
  );
}

afterEach(() => document.body.replaceChildren());

describe('createNewTabContent', () => {
  it('offers the ways on with their hotkeys and leaves out missing commands', async () => {
    const { leaf, switcher } = await setup({ 'a.md': '' });
    expect(leaf.containerEl.querySelector('.empty-state-title')?.textContent).toBe(
      'Keine Datei geöffnet.',
    );
    expect(actions(leaf)).toEqual(['Neue Notiz', 'Datei suchen …Strg+O', 'Tab schließen']);
    const mascot = leaf.containerEl.querySelector<HTMLImageElement>('.mycel-mascot');
    expect(mascot?.dataset['pose']).toBe('ruhig');
    expect(mascot?.getAttribute('alt')).toBe('');

    leaf.containerEl.querySelectorAll<HTMLButtonElement>('.empty-state-action')[1]?.click();
    expect(switcher).toHaveBeenCalledOnce();
  });

  it('lets Myko sleep in an empty vault and wakes him with the first file', async () => {
    const { vault, leaf } = await setup();
    const mascot = () => leaf.containerEl.querySelector<HTMLImageElement>('.mycel-mascot');
    expect(mascot()?.dataset['pose']).toBe('schlaeft');
    expect(leaf.containerEl.textContent).toContain('Der Vault ist noch leer.');

    await vault.create('Erste.md', '');
    expect(mascot()?.dataset['pose']).toBe('ruhig');
    expect(leaf.containerEl.textContent).toContain('Keine Datei geöffnet.');
  });

  it('lets Myko rejoice in a freshly created vault until the first file, then never again', async () => {
    const { vault, leaf } = await setup({}, true);
    const mascot = () => leaf.containerEl.querySelector<HTMLImageElement>('.mycel-mascot');
    expect(mascot()?.dataset['pose']).toBe('freude');
    expect(leaf.containerEl.textContent).toContain('Der Vault ist angelegt.');

    const file = await vault.create('Erste.md', '');
    expect(mascot()?.dataset['pose']).toBe('ruhig');
    await vault.trash(file);
    // Wieder leer, aber nicht mehr neu: Myko schläft.
    expect(mascot()?.dataset['pose']).toBe('schlaeft');
  });

  it('creates a note in this very tab', async () => {
    const { vault, workspace, leaf, onError } = await setup({ 'Unbenannt.md': '' });
    leaf.containerEl.querySelector<HTMLButtonElement>('.empty-state-action')?.click();
    await vi.waitFor(() => expect(vault.getFile('Unbenannt 1.md')).not.toBeNull());
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe('Unbenannt 1.md'));
    expect(workspace.getLeaf()).toBe(leaf);
    expect(onError).not.toHaveBeenCalled();
  });

  it('falls back to the plain sentence once the content is released', async () => {
    const vault = new Vault(new MemoryVaultAdapter({}));
    await vault.load();
    const workspace = new Workspace({
      document,
      layout: WorkspaceLayout.create(),
      views: new ViewRegistry(),
    });
    const release = workspace.setEmptyViewContent(
      createNewTabContent({
        vault,
        commands: new CommandRegistry(),
        isMac: false,
        onError: vi.fn(),
        actions: [],
      }),
    );
    const leaf = workspace.getLeaf();
    await leaf.setViewState({ type: 'empty' });
    expect(leaf.containerEl.querySelector('.mycel-new-tab')).not.toBeNull();
    release.dispose();
    expect(leaf.containerEl.querySelector('.mycel-new-tab')).toBeNull();
    expect(leaf.containerEl.textContent).toContain('Keine Datei geöffnet.');
  });
});
