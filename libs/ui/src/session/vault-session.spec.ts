import { TestBed } from '@angular/core/testing';
import type { Workspace } from '@mycel/api-v2';
import {
  MemoryVaultAdapter,
  type MetadataParser,
  VAULT_CHANNELS,
  type VaultAdapter,
  type VaultChange,
  type VaultMethod,
} from '@mycel/core';
import { fileExplorerPlugin } from '../file-explorer/file-explorer-plugin';
import { markdownEditorPlugin } from '../markdown-editor/markdown-editor-plugin';
import { CORE_PLUGINS, type CorePlugin } from './core-plugin';
import { METADATA_PARSER } from './metadata-parser';
import { VAULT_BRIDGE, type VaultBridge } from './vault-bridge';
import { LAYOUT_FILE, VaultSession } from './vault-session';

/** Findet nur `[[Ziel]]`; die echte Grammatik liegt außerhalb von `libs/ui` (Schichtgrenzen). */
const linkParser: MetadataParser = {
  parse: async (text) => {
    const position = { start: { line: 0, col: 0, offset: 0 }, end: { line: 0, col: 0, offset: 0 } };
    const links = [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map((match) => ({
      link: match[1] ?? '',
      original: match[0],
      position,
    }));
    return links.length > 0 ? { links } : {};
  },
};

/** Brücke wie im Renderer, aber über einem Speicher-Adapter statt IPC. */
function fakeBridge(adapter: MemoryVaultAdapter) {
  const listeners: ((changes: VaultChange[]) => void)[] = [];
  const bridge: VaultBridge = {
    open: async () => ({ root: '/vaults/Test', name: 'Test' }),
    invoke: async (channel, method, args) => {
      if (channel !== VAULT_CHANNELS.call) throw new Error(`Kanal ${channel}`);
      const fn = adapter[method as VaultMethod] as (...params: unknown[]) => Promise<unknown>;
      return fn.apply(adapter as VaultAdapter, args as unknown[]);
    },
    onChanged: (listener) => {
      listeners.push(listener);
      return () => listeners.splice(listeners.indexOf(listener), 1);
    },
  };
  return { bridge, emit: (changes: VaultChange[]) => listeners.forEach((l) => l(changes)) };
}

function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const { bridge, emit } = fakeBridge(adapter);
  TestBed.configureTestingModule({
    providers: [
      { provide: VAULT_BRIDGE, useValue: bridge },
      { provide: CORE_PLUGINS, useValue: [fileExplorerPlugin, markdownEditorPlugin] },
      { provide: METADATA_PARSER, useValue: linkParser },
    ],
  });
  const session = TestBed.inject(VaultSession);
  const shell = {
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  };
  return { adapter, session, shell, emit };
}

describe('VaultSession', () => {
  it('opens a vault with the file explorer in the left sidebar', async () => {
    const { session, shell } = setup({ 'a.md': '# A' });

    await session.open(shell);

    expect(session.error()).toBeNull();
    expect(session.info()?.name).toBe('Test');
    expect(session.vault()?.getFile('a.md')).not.toBeNull();
    const layout = session.layout();
    expect(layout?.left.children[0]).toMatchObject({
      kind: 'tabs',
      leaves: [{ viewType: 'file-explorer', title: 'Dateien' }],
    });
  });

  it('opens notes and saves the layout into its own folder', async () => {
    const { session, shell, adapter } = setup({ 'Ordner/b.md': 'Hallo' });
    await session.open(shell);

    const leaf = await session.workspace()!.openFile('Ordner/b.md');
    expect(leaf.containerEl.querySelector('.markdown-source-view .cm-content')?.textContent).toBe(
      'Hallo',
    );
    expect(session.layout()?.activeFile).toBe('Ordner/b.md');

    await session.close();
    const saved = JSON.parse(await adapter.read(LAYOUT_FILE));
    expect(JSON.stringify(saved.main)).toContain('"file":"Ordner/b.md"');
    expect(session.layout()).toBeNull();
  });

  it('restores the saved layout on the next start', async () => {
    const first = setup({ 'a.md': 'A' });
    await first.session.open(first.shell);
    await first.session.workspace()!.openFile('a.md');
    await first.session.close();
    const saved = await first.adapter.read(LAYOUT_FILE);

    TestBed.resetTestingModule();
    const second = setup({ 'a.md': 'A', [LAYOUT_FILE]: saved });
    await second.session.open(second.shell);

    expect(second.session.layout()?.activeFile).toBe('a.md');
    expect(second.session.workspace()!.getLeavesOfType('file-explorer')).toHaveLength(1);
  });

  it('follows changes on disk', async () => {
    const { session, shell, adapter, emit } = setup({});
    await session.open(shell);
    const version = session.treeVersion();

    await adapter.write('neu.md', '');
    emit([{ type: 'create', path: 'neu.md' }]);
    await vi.waitFor(() => expect(session.vault()?.getFile('neu.md')).not.toBeNull());

    expect(session.treeVersion()).toBeGreaterThan(version);
  });

  it('indexes notes in the background and follows edits', async () => {
    const { session, shell } = setup({ 'a.md': '[[b]]', 'b.md': '' });
    await session.open(shell);

    const cache = session.metadataCache()!;
    await cache.whenIdle();
    await vi.waitFor(() => expect(session.indexing()).toBe(false));
    expect(cache.resolvedLinks['a.md']).toEqual({ 'b.md': 1 });

    const vault = session.vault()!;
    await vault.modify(vault.getFile('b.md')!, '[[a]] [[neu]]');
    await cache.whenIdle();
    expect(cache.resolvedLinks['b.md']).toEqual({ 'a.md': 1 });
    expect(cache.unresolvedLinks['b.md']).toEqual({ neu: 1 });
  });

  it('closes core plugins in reverse order while the workspace still exists', async () => {
    const calls: string[] = [];
    const probe = (id: string): CorePlugin => {
      let workspace: Workspace | null = null;
      return {
        id,
        load: (context) => calls.push(`load ${id} ${context.info.root}`),
        onLayoutReady: (ready) => {
          workspace = ready;
        },
        onClose: () => {
          calls.push(`close ${id} ${workspace?.getLeavesOfType('file-explorer').length}`);
        },
      };
    };
    const adapter = new MemoryVaultAdapter({});
    TestBed.configureTestingModule({
      providers: [
        { provide: VAULT_BRIDGE, useValue: fakeBridge(adapter).bridge },
        { provide: CORE_PLUGINS, useValue: [fileExplorerPlugin, probe('a'), probe('b')] },
        { provide: METADATA_PARSER, useValue: linkParser },
      ],
    });
    const session = TestBed.inject(VaultSession);
    await session.open({
      ribbonEl: document.createElement('div'),
      statusBarEl: document.createElement('div'),
    });

    await session.close();

    expect(calls).toEqual(['load a /vaults/Test', 'load b /vaults/Test', 'close b 1', 'close a 1']);
  });

  it('starts fresh when the saved layout is broken', async () => {
    const { session, shell } = setup({ [LAYOUT_FILE]: '{ kaputt' });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await session.open(shell);

    expect(session.error()).toBeNull();
    expect(session.layout()?.main.children).toHaveLength(1);
  });
});
