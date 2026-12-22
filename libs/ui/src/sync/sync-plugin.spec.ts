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
import { SYNC_CHANNELS, WorkspaceLayout, type SyncPrepared } from '@mycel/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYNC_CONSENT_KEY } from './sync-consent';
import { SYNC_COMMAND, syncPlugin } from './sync-plugin';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

beforeEach(() => localStorage.removeItem(SYNC_CONSENT_KEY));

afterEach(async () => {
  await syncPlugin.onClose?.();
  document.body.replaceChildren();
  localStorage.removeItem(SYNC_CONSENT_KEY);
});

const NOTHING: SyncPrepared = { saved: 0, conflicts: [], kept: [], skipped: [] };

async function setup(files: Record<string, string>, prepare: () => Promise<SyncPrepared>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const calls: string[] = [];
  const target = { address: 'https://example.org/notizen.git', branch: 'main' };
  const invoke = async (channel: string): Promise<unknown> => {
    calls.push(channel.replace('mycel:sync:', ''));
    if (channel === SYNC_CHANNELS.target) return target;
    if (channel === SYNC_CHANNELS.prepare) return prepare();
    if (channel === SYNC_CHANNELS.apply) return { changes: [], conflicts: [] };
    return 'published';
  };
  const ribbonEl = document.createElement('div');
  const statusBarEl = document.createElement('div');
  const workbench = new Workbench({ document, vault: adapter, ribbonEl, statusBarEl });
  workbench.views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault));
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const disposables = new DisposableGroup();
  syncPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache: new MetadataCache(vault, { parser: { parse: async () => ({}) } }),
    search: null,
    injector: { get: () => ({ invoke }) } as unknown as EnvironmentInjector,
    disposables,
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  await syncPlugin.onLayoutReady?.(workspace);
  await new Promise((resolve) => setTimeout(resolve));
  return {
    adapter,
    calls,
    target,
    workbench,
    workspace,
    button: () => ribbonEl.querySelector<HTMLElement>('[aria-label="Synchronisieren"]'),
    status: () => statusBarEl.querySelector<HTMLElement>('.plugin-sync'),
  };
}

const notices = () => [...document.querySelectorAll('.notice')].map((el) => el.textContent ?? '');
const confirmButton = () => document.querySelector<HTMLButtonElement>('.modal .mod-cta');

describe('syncPlugin', () => {
  it('fragt beim ersten Mal und nach einem neuen Ziel, wohin der Vault geht', async () => {
    const { button, status, calls, target } = await setup({ '.git/HEAD': '' }, async () => NOTHING);
    button()!.click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    expect(document.querySelector('.modal')?.textContent).toContain(target.address);
    expect(calls).toEqual(['target']);
    confirmButton()!.click();
    await vi.waitFor(() => expect(status()!.textContent).toMatch(/^Synchronisiert um /));
    expect(calls).toEqual(['target', 'prepare', 'apply', 'publish']);
    expect(notices()).toEqual(['Alles ist auf dem neuesten Stand.']);

    status()!.click();
    await vi.waitFor(() => expect(calls).toHaveLength(8));
    expect(confirmButton()).toBeNull();

    target.address = 'https://anderswo.example/x.git';
    await vi.waitFor(() => {
      button()!.click();
      expect(confirmButton()).not.toBeNull();
    });
    expect(calls.at(-1)).toBe('target');
  });

  it('speichert offene Notizen vorher und meldet Konflikte dauerhaft', async () => {
    let saved = '';
    const context = await setup(
      { '.git/HEAD': '', 'Notiz.md': 'A', 'Kopie.md': '' },
      async (): Promise<SyncPrepared> => {
        saved = await context.adapter.read('Notiz.md');
        return {
          saved: 1,
          conflicts: [{ path: 'Notiz.md', copy: 'Kopie.md' }],
          kept: ['Weg.md'],
          skipped: [{ path: 'Film.mp4', reason: 'size' }],
        };
      },
    );
    const leaf = await context.workspace.openFile('Notiz.md');
    (leaf.view as MarkdownView).editorView.dispatch({ changes: { from: 1, insert: 'B' } });
    context.workbench.commands.execute(SYNC_COMMAND);
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    confirmButton()!.click();
    await vi.waitFor(() => expect(notices()).toHaveLength(4));
    expect(saved).toBe('AB');
    expect(notices()[0]).toBe('Synchronisiert: 1 Datei hochgeladen.');
    expect(notices()[1]).toContain('daneben als „Kopie“');
    expect(notices()[2]).toContain('„Weg“');
    expect(notices()[3]).toContain('„Film.mp4“');
    const open = vi.spyOn(context.workspace, 'openFileOrSystem').mockResolvedValue(null);
    document.querySelector<HTMLButtonElement>('.notice-action')!.click();
    expect(open).toHaveBeenCalledWith('Kopie.md', 'split');
  });

  it('zeigt einen Fehler in Klartext und lässt es erneut versuchen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let isOffline = true;
    const { button, status } = await setup({ '.git/HEAD': '' }, async () => {
      if (isOffline) {
        throw new Error(
          "Error invoking remote method 'mycel:sync:prepare': GitError: Der Server ist nicht erreichbar.",
        );
      }
      return NOTHING;
    });
    button()!.click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    confirmButton()!.click();
    await vi.waitFor(() => expect(status()!.textContent).toBe('Nicht synchronisiert'));
    expect(notices()).toEqual([
      'Synchronisieren ist gescheitert. Der Server ist nicht erreichbar.',
    ]);
    isOffline = false;
    status()!.click();
    await vi.waitFor(() => expect(status()!.textContent).toMatch(/^Synchronisiert um /));
  });

  it('zeigt ohne Git-Repository keinen Knopf', async () => {
    const { button, status, calls } = await setup({ 'Notiz.md': '' }, async () => NOTHING);
    expect(button()).toBeNull();
    expect(status()).toBeNull();
    expect(calls).toEqual([]);
  });
});
