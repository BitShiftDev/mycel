import {
  DisposableGroup,
  HoverPopover,
  MarkdownRenderService,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  Workbench,
  type HoverParent,
} from '@mycel/api-v2';
import type { EnvironmentInjector } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pagePreviewPlugin } from './page-preview-plugin';

async function setup() {
  const adapter = new MemoryVaultAdapter({
    'Quelle.md': '',
    'Ziel.md': '# Titel\n\nInhalt der Notiz',
    'Leer.md': '',
    'Buch.pdf': '',
  });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, { parser: { parse: async () => ({}) } });
  await metadataCache.initialize();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  const disposables = new DisposableGroup();
  disposables.add(
    workbench.provideMarkdownRenderer(
      new MarkdownRenderService({
        vault,
        metadataCache,
        postProcessors: workbench.postProcessors,
        hoverLinks: workbench.hoverLinks,
      }),
    ),
  );
  pagePreviewPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: {} as EnvironmentInjector,
    disposables,
  });
  const targetEl = document.createElement('a');
  document.body.append(targetEl);

  function hover(source: string, linktext: string, ctrlKey = false): HoverParent {
    const hoverParent: HoverParent = { hoverPopover: null };
    workbench.hoverLinks.trigger({
      event: new MouseEvent('mouseover', { ctrlKey, metaKey: ctrlKey }),
      source,
      hoverParent,
      targetEl,
      linktext,
      sourcePath: 'Quelle.md',
    });
    return hoverParent;
  }

  return { hover, disposables };
}

describe('pagePreviewPlugin', () => {
  afterEach(() => document.body.replaceChildren());

  it('reicht bei anderen Dateien den Unterpfad an die Einbettung weiter', async () => {
    const render = vi.spyOn(MarkdownRenderService.prototype, 'render');
    const { hover, disposables } = await setup();
    hover('preview', 'Buch.pdf#page=4');
    await vi.waitFor(() => expect(render.mock.calls[0]?.[0]).toBe('![[Buch.pdf#page=4]]'));
    render.mockRestore();
    disposables.dispose();
  });

  it('zeigt die verlinkte Notiz gerendert im Popover', async () => {
    const { hover, disposables } = await setup();
    const parent = hover('preview', 'Ziel');
    const popover = parent.hoverPopover;
    expect(popover).toBeInstanceOf(HoverPopover);
    const hoverEl = (popover as HoverPopover).hoverEl;
    await vi.waitFor(() => expect(hoverEl.querySelector('h1')?.textContent).toBe('Titel'));
    expect(hoverEl.querySelector('.markdown-embed .markdown-preview-view')).not.toBeNull();
    popover?.hide();
    disposables.dispose();
  });

  it('verlangt im Editor Strg bzw. ⌘', async () => {
    const { hover, disposables } = await setup();
    expect(hover('editor', 'Ziel').hoverPopover).toBeNull();
    const parent = hover('editor', 'Ziel', true);
    expect(parent.hoverPopover).toBeInstanceOf(HoverPopover);
    parent.hoverPopover?.hide();
    disposables.dispose();
  });

  it('meldet fehlende Ziele und leere Notizen', async () => {
    const { hover, disposables } = await setup();
    const missing = hover('preview', 'Fehlt#Teil').hoverPopover as HoverPopover;
    expect(missing.hoverEl.textContent).toBe('„Fehlt“ ist noch nicht angelegt.');
    missing.hide();
    const empty = hover('preview', 'Leer').hoverPopover as HoverPopover;
    await vi.waitFor(() => expect(empty.hoverEl.textContent).toBe('„Leer“ ist leer.'));
    empty.hide();
    disposables.dispose();
  });

  it('hört nach dem Schließen des Vaults nicht mehr zu', async () => {
    const { hover, disposables } = await setup();
    disposables.dispose();
    expect(hover('preview', 'Ziel').hoverPopover).toBeNull();
  });
});
