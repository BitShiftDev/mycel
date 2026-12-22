import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SplitSnapshot } from '@mycel/api-v2';
import { MemoryVaultAdapter, VAULT_CHANNELS, type VaultMethod } from '@mycel/core';
import { markdownEditorPlugin } from '../markdown-editor/markdown-editor-plugin';
import { CORE_PLUGINS } from '../session/core-plugin';
import { METADATA_PARSER } from '../session/metadata-parser';
import { VAULT_BRIDGE, type VaultBridge } from '../session/vault-bridge';
import { VaultSession } from '../session/vault-session';
import { POPOUT_NAME_PREFIX, popoutFeatures, popoutTitle, PopoutWindows } from './popout-windows';

/** Ein Fenster, wie `window.open` es liefert, mit eigenem leeren Dokument. */
class FakeWindow extends EventTarget {
  readonly document = document.implementation.createHTMLDocument('');
  closed = false;
  screenX = 40;
  screenY = 50;
  innerWidth = 640;
  innerHeight = 480;

  close(): void {
    this.closed = true;
  }
}

function memoryBridge(files: Record<string, string>): VaultBridge {
  const adapter = new MemoryVaultAdapter(files);
  return {
    choose: async () => '/vaults/Test',
    open: async () => ({ root: '/vaults/Test', name: 'Test' }),
    invoke: async (channel, method, args) => {
      if (channel !== VAULT_CHANNELS.call) throw new Error(`Kanal ${channel}`);
      const fn = adapter[method as VaultMethod] as (...params: unknown[]) => Promise<unknown>;
      return fn.apply(adapter, args as unknown[]);
    },
    onChanged: () => () => undefined,
    recent: async () => [],
    forgetRecent: async () => undefined,
    onCloseRequest: () => () => undefined,
  };
}

async function setup() {
  TestBed.configureTestingModule({
    providers: [
      { provide: VAULT_BRIDGE, useValue: memoryBridge({ 'a.md': 'Alpha', 'b.md': 'Beta' }) },
      { provide: CORE_PLUGINS, useValue: [markdownEditorPlugin] },
      // Der Index spielt für Fenster keine Rolle; ein leerer Parser genügt.
      { provide: METADATA_PARSER, useValue: { parse: async () => ({}) } },
    ],
  });
  const opened: FakeWindow[] = [];
  const open = vi.spyOn(window, 'open').mockImplementation(() => {
    const fake = new FakeWindow();
    opened.push(fake);
    return fake as unknown as Window;
  });
  const session = TestBed.inject(VaultSession);
  const popouts = TestBed.inject(PopoutWindows);
  const appRef = TestBed.inject(ApplicationRef);
  await session.open({
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  const workspace = session.workspace()!;
  const stable = async () => {
    await workspace.whenIdle();
    await appRef.whenStable();
  };
  return { session, popouts, workspace, opened, open, stable };
}

afterEach(() => vi.restoreAllMocks());

describe('popoutTitle', () => {
  const tabs = (id: string, current: string, active = false) => ({
    kind: 'tabs' as const,
    id,
    size: 1,
    current,
    leaves: [
      { id: current, title: `Titel ${current}`, icon: '', viewType: 'x', pinned: false, active },
    ],
    trail: null,
  });
  const split = (...children: SplitSnapshot['children']): SplitSnapshot => ({
    kind: 'split',
    id: 's',
    size: 1,
    direction: 'vertical',
    children,
  });

  it('names the window after the visible tab of the active group', () => {
    expect(popoutTitle(split(tabs('t1', 'a'), tabs('t2', 'b', true)))).toBe('Titel b – Mycel');
    expect(popoutTitle(split(tabs('t1', 'a'), tabs('t2', 'b')))).toBe('Titel a – Mycel');
    expect(popoutTitle(split())).toBe('Mycel');
  });
});

describe('popoutFeatures', () => {
  it('passes the size and, when known, the position', () => {
    expect(popoutFeatures({ width: 800.4, height: 600 })).toBe('popup,width=800,height=600');
    expect(popoutFeatures({ x: 10, y: 20, width: 800, height: 600 })).toBe(
      'popup,width=800,height=600,left=10,top=20',
    );
  });
});

describe('PopoutWindows', () => {
  it('opens a window for a tab moved out and renders the tab there', async () => {
    const { workspace, opened, open, stable, popouts, session } = await setup();
    const announced: string[] = [];
    session.workbench()?.popouts.on(({ type, id }) => announced.push(`${type} ${id}`));
    const leaf = await workspace.openFile('a.md');
    const style = document.createElement('style');
    style.textContent = '.probe { color: var(--text-normal); }';
    document.head.append(style);

    const windowId = workspace.moveLeafToWindow(leaf, { width: 500, height: 400 });
    await stable();

    expect(open).toHaveBeenCalledExactlyOnceWith(
      '',
      `${POPOUT_NAME_PREFIX}${windowId}`,
      'popup,width=500,height=400',
    );
    expect(announced).toEqual([`open ${windowId}`]);
    const popout = opened[0]!;
    expect(popouts.openWindows.get(windowId)).toBe(popout);
    const root = popout.document.querySelector('.app-container .workspace .mod-root');
    expect(root?.classList).toContain('workspace-split');
    expect(root?.querySelector('.workspace-leaf .cm-content')?.textContent).toBe('Alpha');
    expect(leaf.containerEl.ownerDocument).toBe(popout.document);
    expect(popout.document.title).toBe('a – Mycel');
    expect(popout.document.body.className).toBe(document.body.className);
    expect([...popout.document.head.querySelectorAll('style')].map((s) => s.textContent)).toContain(
      style.textContent,
    );

    // Später hinzugefügte Styles, etwa von Plugins, kommen nach.
    const late = document.createElement('style');
    late.textContent = '.later { color: var(--text-muted); }';
    document.head.append(late);
    await Promise.resolve();
    expect(popout.document.head.lastElementChild?.textContent).toBe(late.textContent);

    // Styles von Plugins stehen vor dem Theme, im Popout an derselben Stelle.
    const anchor = document.head.querySelector('style[data-mycel-css="theme"]')!;
    const pluginStyle = document.createElement('style');
    pluginStyle.textContent = '.plugin { color: var(--text-accent); }';
    document.head.insertBefore(pluginStyle, anchor);
    await Promise.resolve();
    const mirrored = [...popout.document.head.children];
    const pluginIndex = mirrored.findIndex((el) => el.textContent === pluginStyle.textContent);
    const themeIndex = mirrored.findIndex((el) => el.getAttribute('data-mycel-css') === 'theme');
    expect(pluginIndex).toBeGreaterThanOrEqual(0);
    expect(pluginIndex).toBe(themeIndex - 1);
    style.remove();
    late.remove();
    pluginStyle.remove();
  });

  it('closes the window when its last tab moves back', async () => {
    const { workspace, opened, stable, popouts } = await setup();
    const leaf = await workspace.openFile('a.md');
    const main = workspace.layout.getMostRecentLeaf('main');
    workspace.moveLeafToWindow(leaf);
    await stable();

    workspace.moveLeaf(leaf, workspace.layout.leaves(workspace.layout.main)[0]!.parent.id);
    await stable();

    expect(opened[0]?.closed).toBe(true);
    expect(popouts.openWindows.size).toBe(0);
    // Ohne App-Shell im Test hängt niemand den Tab im Hauptfenster ein; das Popout ist leer.
    expect(opened[0]!.document.contains(leaf.containerEl)).toBe(false);
    expect(main).not.toBeNull();
  });

  it('closes the tabs when the user closes the window and remembers its bounds', async () => {
    const { workspace, opened, stable, session } = await setup();
    const leaf = await workspace.openFile('a.md');
    const windowId = workspace.moveLeafToWindow(leaf);
    await stable();
    const popout = opened[0]!;

    vi.useFakeTimers();
    popout.dispatchEvent(new Event('resize'));
    vi.runAllTimers();
    vi.useRealTimers();
    expect(workspace.layout.floating[0]?.bounds).toEqual({ x: 40, y: 50, width: 640, height: 480 });

    popout.dispatchEvent(new Event('pagehide'));
    await stable();
    expect(workspace.layout.floating).toEqual([]);
    expect(workspace.getLeafById(leaf.id)).toBeNull();
    expect(session.layout()?.windows).toEqual([]);
    expect(windowId).toBeTruthy();
  });

  it('closes the tabs again if the window cannot be opened', async () => {
    const { workspace, open, stable, session } = await setup();
    open.mockReturnValue(null);
    const leaf = await workspace.openFile('a.md');
    workspace.moveLeafToWindow(leaf);
    await stable();

    expect(workspace.layout.floating).toEqual([]);
    expect(session.error()).toMatch(/Fenster konnte nicht geöffnet werden/);
  });
});
