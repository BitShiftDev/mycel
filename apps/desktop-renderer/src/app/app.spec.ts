import { TestBed } from '@angular/core/testing';
import { MemoryVaultAdapter, VAULT_CHANNELS, type VaultMethod } from '@mycel/core';
import {
  CORE_PLUGINS,
  fileExplorerPlugin,
  markdownEditorPlugin,
  METADATA_PARSER,
  settingsPlugin,
  VAULT_BRIDGE,
  vaultSwitcherPlugin,
  workspaceCommandsPlugin,
  type VaultBridge,
} from '@mycel/ui';
import { inlineMetadataParser } from '@mycel/worker';
import { App } from './app';

/** Brücke über einem Speicher-Adapter, damit die Shell ohne Electron einen Vault öffnet. */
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

async function settle(fixture: { whenStable(): Promise<unknown> }) {
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

describe('App', () => {
  it('renders the workspace structure that themes and plugins rely on', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('.workspace .workspace-split.mod-root')).not.toBeNull();
    expect(root.querySelector('.workspace-ribbon')).not.toBeNull();
    expect(root.querySelector('.status-bar')).not.toBeNull();
    // Ohne Electron gibt es nichts zu öffnen.
    expect(root.querySelector('.mycel-empty-state button')).toBeNull();
  });

  it('opens the vault that was open last without a click', async () => {
    const opened: (string | undefined)[] = [];
    const bridge: VaultBridge = {
      ...memoryBridge({ 'a.md': 'A' }),
      recent: async () => [{ path: '/vaults/Letzter', name: 'Letzter', openedAt: 2 }],
      open: async (path) => {
        opened.push(path);
        return { root: path ?? '', name: 'Letzter' };
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: VAULT_BRIDGE, useValue: bridge },
        { provide: CORE_PLUGINS, useValue: [fileExplorerPlugin, markdownEditorPlugin] },
        { provide: METADATA_PARSER, useValue: inlineMetadataParser },
      ],
    });
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;

    await vi.waitFor(() => expect(root.querySelector('.tree-item-self')).not.toBeNull());

    expect(opened).toEqual(['/vaults/Letzter']);
    expect(root.querySelector('.mycel-empty-state')).toBeNull();
  });

  it('offers the recent vaults on the start page and drops one on request', async () => {
    let recent = [
      { path: '/vaults/A', name: 'A', openedAt: 2 },
      { path: '/vaults/B', name: 'B', openedAt: 1 },
    ];
    const bridge: VaultBridge = {
      ...memoryBridge({}),
      recent: async () => recent,
      forgetRecent: async (path) => void (recent = recent.filter((v) => v.path !== path)),
      // Der letzte Vault ist weg: Öffnen schlägt fehl, die Startseite bleibt.
      open: async () => {
        throw new Error('Ordner existiert nicht.');
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: VAULT_BRIDGE, useValue: bridge }] });
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;
    const names = () =>
      [...root.querySelectorAll('.mycel-recent-name')].map((el) => el.textContent?.trim());

    await vi.waitFor(() => expect(names()).toEqual(['A', 'B']));
    expect(root.querySelector('.mycel-error-banner')?.textContent).toContain(
      'Ordner existiert nicht.',
    );

    root.querySelector<HTMLButtonElement>('.mycel-recent-forget')!.click();

    await vi.waitFor(() => expect(names()).toEqual(['B']));
  });

  it('offers to open or to create a vault, and explains it without a vault list', async () => {
    const modes: (string | undefined)[] = [];
    const bridge: VaultBridge = {
      ...memoryBridge({}),
      choose: async (mode) => {
        modes.push(mode);
        return null;
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: VAULT_BRIDGE, useValue: bridge }] });
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();

    await vi.waitFor(() => expect(root.querySelector('.mycel-welcome-actions')).not.toBeNull());
    const labels = [...root.querySelectorAll('.mycel-welcome-card-title')].map((title) =>
      title.textContent?.trim(),
    );
    expect(labels).toEqual(['Vault öffnen …', 'Neuen Vault anlegen …']);
    expect(root.querySelector('.mycel-welcome-mascot')?.getAttribute('alt')).toBe('');
    // Ohne frühere Vaults erklärt jede Karte, was der Klick tut.
    expect(root.querySelector('.mycel-welcome-card-text')?.textContent).toContain(
      'Markdown-Dateien',
    );

    root.querySelector<HTMLButtonElement>('.mycel-welcome-actions button.mod-cta')!.click();
    await vi.waitFor(() => expect(modes).toEqual(['open']));
    root.querySelectorAll<HTMLButtonElement>('.mycel-welcome-actions button')[1]!.click();
    await vi.waitFor(() => expect(modes).toEqual(['open', 'create']));
  });

  it('lets the user dismiss an error banner', async () => {
    const bridge: VaultBridge = {
      ...memoryBridge({}),
      open: async () => {
        throw new Error('Ordner existiert nicht.');
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: VAULT_BRIDGE, useValue: bridge }] });
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;
    const banner = () => root.querySelector('.mycel-error-banner');
    await fixture.whenStable();

    await vi.waitFor(() => expect(root.querySelector('.mycel-empty-state button')).not.toBeNull());
    root.querySelector<HTMLButtonElement>('.mycel-empty-state button.mod-cta')!.click();
    await vi.waitFor(() => expect(banner()).not.toBeNull());
    // Myko steht still daneben und ist Schmuck: Der Text sagt alles.
    const mascot = banner()!.querySelector<HTMLImageElement>('.mycel-mascot')!;
    expect(mascot.dataset['pose']).toBe('traurig');
    expect(mascot.getAttribute('src')).toMatch(/\/mascot\/myko-traurig\.svg$/);
    expect(mascot.getAttribute('alt')).toBe('');

    root.querySelector<HTMLButtonElement>('.mycel-error-dismiss')!.click();

    await vi.waitFor(() => expect(banner()).toBeNull());
  });

  it('opens a vault, shows the file tree and opens notes in tabs', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: VAULT_BRIDGE, useValue: memoryBridge({ 'Ordner/b.md': 'B', 'a.md': 'A' }) },
        { provide: CORE_PLUGINS, useValue: [fileExplorerPlugin, markdownEditorPlugin] },
        { provide: METADATA_PARSER, useValue: inlineMetadataParser },
      ],
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    await vi.waitFor(() => expect(root.querySelector('.mycel-empty-state button')).not.toBeNull());
    root.querySelector<HTMLButtonElement>('.mycel-empty-state button')!.click();
    await settle(fixture);

    const dock = root.querySelector('.workspace-split.mod-sidedock.mod-left-split')!;
    const titles = [...dock.querySelectorAll('.tree-item-self')].map((el) =>
      el.textContent?.trim(),
    );
    expect(titles).toEqual(['Ordner', 'a']);

    dock.querySelector<HTMLButtonElement>('.nav-folder-title')!.click();
    await settle(fixture);
    dock.querySelector<HTMLButtonElement>('[data-path="Ordner/b.md"]')!.click();
    await settle(fixture);

    const main = root.querySelector('my-split-pane.mod-root')!;
    const visibleLeaf = main.querySelector(
      '.workspace-tab-container > .workspace-leaf:not([hidden])',
    );
    expect(visibleLeaf?.querySelector('.workspace-leaf-content')?.getAttribute('data-type')).toBe(
      'markdown',
    );
    expect(visibleLeaf?.querySelector('.markdown-source-view .cm-content')?.textContent).toBe('B');
    expect(main.querySelector('.workspace-tab-header.is-active')?.textContent).toContain('b');
    expect(dock.querySelector('[data-path="Ordner/b.md"]')?.classList).toContain('is-active');

    // Strg-Klick öffnet einen zweiten Tab; Schließen räumt ihn wieder ab.
    dock
      .querySelector<HTMLButtonElement>('[data-path="a.md"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    await settle(fixture);
    expect(main.querySelectorAll('.workspace-tab-header')).toHaveLength(2);
    expect(main.querySelectorAll('.workspace-tab-container > .workspace-leaf')).toHaveLength(2);

    main
      .querySelector<HTMLButtonElement>(
        '.workspace-tab-header.is-active .workspace-tab-header-inner-close-button',
      )!
      .click();
    await settle(fixture);
    expect(main.querySelectorAll('.workspace-tab-header')).toHaveLength(1);
    expect(main.querySelectorAll('.workspace-tab-container > .workspace-leaf')).toHaveLength(1);
  });

  it('offers settings and the vault switcher below the left sidebar', async () => {
    const opened: string[] = [];
    const memory = memoryBridge({ 'a.md': 'A' });
    const bridge: VaultBridge = {
      ...memory,
      recent: async () => [
        { path: '/vaults/Test', name: 'Test', openedAt: 2 },
        { path: '/vaults/Anderer', name: 'Anderer', openedAt: 1 },
      ],
      open: async (path) => {
        opened.push(path);
        return { root: path, name: path.split('/').at(-1)! };
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: VAULT_BRIDGE, useValue: bridge },
        {
          provide: CORE_PLUGINS,
          useValue: [fileExplorerPlugin, markdownEditorPlugin, settingsPlugin, vaultSwitcherPlugin],
        },
        { provide: METADATA_PARSER, useValue: inlineMetadataParser },
      ],
    });
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;
    const name = () => root.querySelector('.workspace-drawer-vault-name')?.textContent;
    await vi.waitFor(() => expect(name()).toBe('Test'));
    expect(root.querySelectorAll('.workspace-ribbon .mycel-ribbon-footer')).toHaveLength(2);

    root.querySelector<HTMLButtonElement>('.mycel-open-settings')!.click();
    expect(document.querySelector('.modal.mod-settings')).not.toBeNull();
    document.querySelector<HTMLElement>('.modal-close-button')!.click();

    root.querySelector<HTMLButtonElement>('.workspace-drawer-vault-switcher')!.click();
    const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
    expect(items.map((item) => item.textContent)).toEqual([
      'Vault wechseln',
      'Test/vaults/Test',
      'Anderer/vaults/Anderer',
      'Anderen Ordner öffnen …',
      'Neuen Vault anlegen …',
    ]);
    expect(items[1]!.getAttribute('aria-checked')).toBe('true');

    items[2]!.click();
    await vi.waitFor(() => expect(name()).toBe('Anderer'));
    expect(opened).toEqual(['/vaults/Test', '/vaults/Anderer']);
    // Der alte Vault hat seine Knöpfe mitgenommen.
    expect(root.querySelectorAll('.workspace-ribbon .mycel-ribbon-footer')).toHaveLength(2);
  });

  it('splits a tab from its context menu and shows the icons of the tabs', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: VAULT_BRIDGE, useValue: memoryBridge({ 'a.md': 'A' }) },
        {
          provide: CORE_PLUGINS,
          useValue: [fileExplorerPlugin, markdownEditorPlugin, workspaceCommandsPlugin],
        },
        { provide: METADATA_PARSER, useValue: inlineMetadataParser },
      ],
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => expect(root.querySelector('.mycel-empty-state button')).not.toBeNull());
    root.querySelector<HTMLButtonElement>('.mycel-empty-state button')!.click();
    await settle(fixture);
    root.querySelector<HTMLButtonElement>('[data-path="a.md"]')!.click();
    await settle(fixture);

    const main = root.querySelector('my-split-pane.mod-root')!;
    const header = main.querySelector('.workspace-tab-header')!;
    expect(
      header.querySelector('.workspace-tab-header-inner-icon svg.svg-icon.file-text'),
    ).not.toBeNull();

    header.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }),
    );
    const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
    expect(items.map((item) => item.textContent)).toEqual([
      'Rechts teilen',
      'Unten teilen',
      'In neues Fenster verschieben',
      'Anheften',
      'Schließen',
    ]);
    items[0]!.click();
    await settle(fixture);

    const groups = main.querySelectorAll(':scope > .workspace-tabs');
    expect(groups).toHaveLength(2);
    expect(main.querySelectorAll(':scope > .workspace-leaf-resize-handle')).toHaveLength(1);
    expect(
      [...main.querySelectorAll('.workspace-leaf:not([hidden]) .cm-content')].map(
        (el) => el.textContent,
      ),
    ).toEqual(['A', 'A']);
    expect(document.querySelector('.menu')).toBeNull();
  });
});
