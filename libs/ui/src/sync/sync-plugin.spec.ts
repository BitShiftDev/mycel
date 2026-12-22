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
import { SYNC_CHANNELS, SYNC_OFFLINE, WorkspaceLayout, type SyncPrepared } from '@mycel/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFLICTS_VIEW_TYPE } from './show-conflicts';
import { SYNC_AUTOMATIC_KEY, SYNC_CONSENT_KEY } from './sync-consent';
import { SYNC_COMMAND, syncPlugin } from './sync-plugin';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

beforeEach(() => localStorage.clear());

afterEach(async () => {
  await syncPlugin.onClose?.();
  document.body.replaceChildren();
  localStorage.clear();
  vi.restoreAllMocks();
});

const NOTHING: SyncPrepared = { saved: 0, conflicts: [], kept: [], skipped: [] };

async function setup(files: Record<string, string>, prepare: () => Promise<SyncPrepared>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const calls: string[] = [];
  const steps: unknown[] = [];
  const progress = vi.fn();
  const target = { address: 'https://example.org/notizen.git', branch: 'main' };
  const invoke = async (channel: string, options?: unknown): Promise<unknown> => {
    if (channel === SYNC_CHANNELS.prepare) steps.push(options);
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
    injector: {
      get: () => ({ invoke, reportCloseProgress: progress }),
    } as unknown as EnvironmentInjector,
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
    vault,
    calls,
    steps,
    progress,
    disposables,
    target,
    workbench,
    workspace,
    button: () => ribbonEl.querySelector<HTMLElement>('[aria-label="Synchronisieren"]'),
    status: () => statusBarEl.querySelector<HTMLElement>('.plugin-sync'),
  };
}

const notices = () => [...document.querySelectorAll('.notice')].map((el) => el.textContent ?? '');
/** Der Nutzer hat das Ziel schon bestätigt und den automatischen Sync eingeschaltet. */
function enableAutomatic() {
  localStorage.setItem(
    SYNC_CONSENT_KEY,
    JSON.stringify({ '/test': 'https://example.org/notizen.git main' }),
  );
  localStorage.setItem(SYNC_AUTOMATIC_KEY, JSON.stringify({ '/test': true }));
}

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
    expect(notices()[0]).toBe('Alles ist auf dem neuesten Stand.');
    // Nach dem ersten Mal bietet Mycel den automatischen Sync an, aber nur dann.
    expect(notices()[1]).toContain('künftig von selbst');
    document.querySelector<HTMLButtonElement>('.notice-action.mod-secondary')!.click();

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
    await vi.waitFor(() => expect(notices()).toHaveLength(5));
    expect(saved).toBe('AB');
    expect(notices()[0]).toBe('Synchronisiert: 1 Datei hochgeladen.');
    expect(notices()[1]).toContain('daneben als „Kopie“');
    expect(notices()[2]).toContain('„Weg“');
    expect(notices()[3]).toContain('„Film.mp4“');
    const show = vi.fn();
    vi.spyOn(context.workspace, 'getLeaf').mockReturnValue({ setViewState: show } as never);
    vi.spyOn(context.workspace, 'revealLeaf').mockReturnValue();
    vi.spyOn(context.workspace, 'setActiveLeaf').mockReturnValue();
    document.querySelector<HTMLButtonElement>('.notice-action')!.click();
    expect(show).toHaveBeenCalledWith({ type: CONFLICTS_VIEW_TYPE, state: { path: 'Kopie.md' } });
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

  it('gleicht eingeschaltet beim Öffnen ab, ohne Hinweis und ohne Anmeldefenster', async () => {
    enableAutomatic();
    const { status, steps, vault } = await setup(
      { '.git/HEAD': '', 'A.md': '' },
      async () => NOTHING,
    );
    await vi.waitFor(() => expect(status()!.textContent).toMatch(/^Synchronisiert um /));
    expect(steps).toEqual([{ isUnattended: true }]);
    expect(notices()).toEqual([]);
    await vault.modify(vault.getFile('A.md')!, 'neu');
    expect(status()!.textContent).toBe('Änderungen offen');
  });

  it('lädt von selbst nie an ein neues Ziel hoch', async () => {
    enableAutomatic();
    localStorage.setItem(SYNC_CONSENT_KEY, JSON.stringify({ '/test': 'https://alt.example main' }));
    const { status, calls } = await setup({ '.git/HEAD': '' }, async () => NOTHING);
    await vi.waitFor(() => expect(status()!.textContent).toBe('Sync angehalten'));
    expect(calls).toEqual(['target']);
    expect(confirmButton()).toBeNull();
    status()!.click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    confirmButton()!.click();
    await vi.waitFor(() => expect(status()!.textContent).toMatch(/^Synchronisiert um /));
  });

  it('meldet fehlendes Netz nur in der Statusleiste, andere Fehler einmal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    enableAutomatic();
    let message = SYNC_OFFLINE;
    const { status, calls } = await setup({ '.git/HEAD': '' }, async () => {
      throw new Error(`Error invoking remote method 'x': GitError: ${message}`);
    });
    await vi.waitFor(() => expect(status()!.textContent).toBe('Offline'));
    expect(notices()).toEqual([]);
    message = 'Der Server hat die Anmeldung abgelehnt.';
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(status()!.textContent).toBe('Nicht synchronisiert'));
    expect(notices()).toHaveLength(1);
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(calls).toHaveLength(6));
    await new Promise((resolve) => setTimeout(resolve));
    expect(notices()).toHaveLength(1);
  });

  it('zählt fremde Änderungen nicht als eigene und lädt beim Schließen nur eigene hoch', async () => {
    enableAutomatic();
    const context = await setup({ '.git/HEAD': '', 'A.md': '' }, async () => NOTHING);
    await vi.waitFor(() => expect(context.status()!.textContent).toMatch(/^Synchronisiert um /));
    await syncPlugin.onQuit?.();
    expect(context.steps).toHaveLength(1);
    expect(context.progress).not.toHaveBeenCalled();
  });

  it('wartet beim Schließen auf den Upload, und „Nicht warten“ bricht das ab', async () => {
    enableAutomatic();
    let finish: () => void = () => undefined;
    let isFirst = true;
    const context = await setup({ '.git/HEAD': '', 'A.md': '' }, async () => {
      if (!isFirst) await new Promise<void>((resolve) => (finish = resolve));
      isFirst = false;
      return NOTHING;
    });
    await vi.waitFor(() => expect(context.status()!.textContent).toMatch(/^Synchronisiert um /));
    await context.vault.modify(context.vault.getFile('A.md')!, 'neu');
    const quit = Promise.resolve(syncPlugin.onQuit?.());
    await vi.waitFor(() => expect(context.steps).toHaveLength(2));
    expect(context.progress).toHaveBeenCalled();
    await vi.waitFor(() => expect(document.querySelector('.modal')).not.toBeNull());
    [...document.querySelectorAll<HTMLButtonElement>('.modal button')]
      .find((button) => button.textContent === 'Nicht warten')!
      .click();
    await quit;
    expect(document.querySelector('.modal')).toBeNull();
    finish();
    await new Promise((resolve) => setTimeout(resolve));
    expect(context.calls.at(-1)).toBe('prepare');
    // `onClose` danach versucht es nicht noch einmal.
    await syncPlugin.onClose?.();
    expect(context.steps).toHaveLength(2);
  });

  it('schaltet in den Einstellungen um und fragt dabei nach dem Ziel', async () => {
    const { workbench, calls } = await setup({ '.git/HEAD': '' }, async () => NOTHING);
    const tab = workbench.settingTabs.list().find(({ id }) => id === 'sync')!;
    tab.display();
    const toggle = () => tab.containerEl.querySelector<HTMLElement>('[role="switch"]')!;
    await vi.waitFor(() => expect(toggle()).not.toBeNull());
    toggle().click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    document.querySelector<HTMLButtonElement>('.modal button:not(.mod-cta)')!.click();
    await vi.waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('false'));
    expect(localStorage.getItem(SYNC_AUTOMATIC_KEY)).toBeNull();

    toggle().click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    confirmButton()!.click();
    await vi.waitFor(() => expect(calls).toContain('publish'));
    expect(localStorage.getItem(SYNC_AUTOMATIC_KEY)).toContain('true');
    toggle().click();
    await vi.waitFor(() => expect(localStorage.getItem(SYNC_AUTOMATIC_KEY)).toContain('false'));
  });
});
