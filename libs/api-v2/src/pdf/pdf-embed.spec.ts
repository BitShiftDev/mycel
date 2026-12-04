// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CanvasView } from '../canvas/canvas-view';
import { CommandRegistry } from '../commands/command-registry';
import { Keymap } from '../keymap/keymap';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry, type RenderChild } from '../markdown/post-processors';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { createFakePdfLibraries } from './testing/fake-pdfjs';

afterEach(() => {
  delete (window as Window & { pdfjsLib?: unknown }).pdfjsLib;
  document.body.replaceChildren();
});

async function setup(files: Record<string, string> = {}) {
  const vault = new Vault(new MemoryVaultAdapter({ 'Buch.pdf': 'pdf:5', ...files }));
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const { libraries, log } = createFakePdfLibraries(document);
  const renderer = new MarkdownRenderService({
    vault,
    metadataCache,
    postProcessors: new PostProcessorRegistry(),
    libraries,
  });
  const children: RenderChild[] = [];
  const render = async (markdown: string) => {
    const el = document.createElement('div');
    document.body.append(el);
    await renderer.render(markdown, el, 'Notiz.md', {
      addChild: (child) => {
        children.push(child);
        child.load();
      },
    });
    return el;
  };
  return { vault, metadataCache, renderer, render, children, log };
}

const pageInput = (root: Element) => root.querySelector<HTMLInputElement>('.pdf-page-input')?.value;

describe('PDF-Einbettungen', () => {
  it('zeigen das Dokument ab der Seite aus dem Link in der gewünschten Höhe', async () => {
    const { render, children, renderer } = await setup();
    const opened: unknown[][] = [];
    renderer.linkOpener = (...args) => opened.push(args);
    const el = await render('![[Buch.pdf#page=3&height=320]]');
    const embed = el.querySelector<HTMLElement>('.internal-embed.pdf-embed')!;
    expect(embed.style.getPropertyValue('--pdf-embed-height')).toBe('320px');
    await vi.waitFor(() => expect(pageInput(embed)).toBe('3'));
    embed.querySelector<HTMLButtonElement>('[aria-label="In neuem Tab öffnen"]')!.click();
    expect(opened).toEqual([['Buch.pdf#page=3', 'Notiz.md', 'tab']]);
    for (const child of children) child.unload();
    expect(embed.querySelector('.pdf-container')).toBeNull();
  });

  it('laden erst, wenn sie in Sichtweite kommen', async () => {
    const seen: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
    class Observer {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        seen.push(callback);
      }
      observe(): void {}
      disconnect(): void {}
    }
    const view = window as unknown as { IntersectionObserver?: unknown };
    view.IntersectionObserver = Observer;
    try {
      const { render, log } = await setup();
      const el = await render('![[Buch.pdf]]');
      expect(el.querySelector('.pdf-toolbar')).not.toBeNull();
      expect(log.scripts).toEqual([]);
      seen[0]!([{ isIntersecting: false }]);
      expect(log.scripts).toEqual([]);
      seen[0]!([{ isIntersecting: true }]);
      await vi.waitFor(() => expect(pageInput(el)).toBe('1'));
    } finally {
      delete view.IntersectionObserver;
    }
  });

  it('beginnen in einer Canvas-Dateikarte auf der Seite aus dem Unterpfad', async () => {
    const canvas = JSON.stringify({
      nodes: [
        {
          id: 'p',
          type: 'file',
          file: 'Buch.pdf',
          subpath: '#page=4',
          x: 0,
          y: 0,
          width: 400,
          height: 500,
        },
      ],
    });
    const { renderer } = await setup({ 'Plan.canvas': canvas });
    const keymap = new Keymap({ commands: new CommandRegistry(), isMac: false });
    const views = new ViewRegistry();
    views.register('canvas', (leaf) => new CanvasView(leaf, { renderer, keymap }));
    views.registerExtensions(['canvas'], 'canvas');
    const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
    document.body.append(workspace.getLeaf().containerEl);
    const leaf = await workspace.openFile('Plan.canvas');
    document.body.append(leaf.containerEl);
    await vi.waitFor(() => {
      const card = leaf.containerEl.querySelector('.canvas-node-content.mod-pdf .pdf-embed');
      expect(card && pageInput(card)).toBe('4');
    });
    await leaf.view!.close();
  });
});
