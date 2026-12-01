import { TestBed } from '@angular/core/testing';
import { MemoryVaultAdapter, VAULT_CHANNELS, type VaultMethod } from '@mycel/core';
import {
  CORE_PLUGINS,
  fileExplorerPlugin,
  markdownEditorPlugin,
  METADATA_PARSER,
  VAULT_BRIDGE,
  workspaceCommandsPlugin,
  type VaultBridge,
} from '@mycel/ui';
import { inlineMetadataParser } from '@mycel/worker';
import { App } from './app';

/** Brücke über einem Speicher-Adapter, damit die Shell ohne Electron einen Vault öffnet. */
function memoryBridge(files: Record<string, string>): VaultBridge {
  const adapter = new MemoryVaultAdapter(files);
  return {
    open: async () => ({ root: '/vaults/Test', name: 'Test' }),
    invoke: async (channel, method, args) => {
      if (channel !== VAULT_CHANNELS.call) throw new Error(`Kanal ${channel}`);
      const fn = adapter[method as VaultMethod] as (...params: unknown[]) => Promise<unknown>;
      return fn.apply(adapter, args as unknown[]);
    },
    onChanged: () => () => undefined,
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
