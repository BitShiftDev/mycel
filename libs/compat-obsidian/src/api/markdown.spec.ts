// @vitest-environment jsdom
import {
  MarkdownRenderService,
  MemoryVaultAdapter,
  Workbench,
  type PostProcessorContext,
} from '@mycel/api-v2';
import { MetadataCache, Vault } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { Component, isComponentLoaded } from './component';
import { MarkdownPreviewRenderer, MarkdownRenderChild, MarkdownRenderer } from './markdown';
import { Plugin } from './plugin';

class TestPlugin extends Plugin {}

async function setup() {
  const adapter = new MemoryVaultAdapter({ 'Notiz.md': '---\nart: test\n---\n', 'Da.md': '' });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  workbench.provideMarkdownRenderer(
    new MarkdownRenderService({ vault, metadataCache, postProcessors: workbench.postProcessors }),
  );
  const app = new App(workbench);
  const plugin = new TestPlugin(app, {
    id: 'test',
    name: 'Test',
    author: '',
    version: '1.0.0',
    minAppVersion: '1.0.0',
    description: '',
  });
  plugin.load();
  return { app, workbench, plugin };
}

/** Lässt die Kette über ein Element laufen, wie es die Leseansicht tut. */
async function runChain(workbench: Workbench, el: HTMLElement, context: PostProcessorContext) {
  for (const processor of workbench.postProcessors.list()) await processor(el, context);
}

function apiContext(addChild = vi.fn()): PostProcessorContext {
  return {
    docId: 'doc',
    sourcePath: 'Notiz.md',
    frontmatter: { art: 'test' },
    containerEl: document.createElement('div'),
    addChild,
    getSectionInfo: () => ({ text: 'x', lineStart: 0, lineEnd: 0 }),
  };
}

describe('Markdown in der Kompatibilitätsschicht', () => {
  it('meldet Post-Processor mit dem Plugin an und ab', async () => {
    const { workbench, plugin } = await setup();
    const seen: unknown[] = [];
    plugin.registerMarkdownPostProcessor((el, ctx) => {
      seen.push([el.textContent, ctx.sourcePath, ctx.frontmatter, ctx.getSectionInfo(el)]);
    });
    const el = document.createElement('div');
    el.textContent = 'Abschnitt';
    await runChain(workbench, el, apiContext());
    expect(seen).toEqual([
      ['Abschnitt', 'Notiz.md', { art: 'test' }, { text: 'x', lineStart: 0, lineEnd: 0 }],
    ]);

    plugin.unload();
    expect(workbench.postProcessors.list()).toEqual([]);
  });

  it('gibt Kinder aus Post-Processorn an die Leseansicht weiter', async () => {
    const { workbench, plugin } = await setup();
    const addChild = vi.fn();
    plugin.registerMarkdownPostProcessor((el, ctx) => ctx.addChild(new MarkdownRenderChild(el)));
    await runChain(workbench, document.createElement('div'), apiContext(addChild));
    expect(addChild.mock.calls[0]?.[0]).toBeInstanceOf(MarkdownRenderChild);
  });

  it('rendert Codeblöcke einer Sprache über den Handler des Plugins', async () => {
    const { workbench, plugin } = await setup();
    plugin.registerMarkdownCodeBlockProcessor('zaehler', (source, el) => {
      el.textContent = String(source.split('\n').length);
    });
    const el = document.createElement('div');
    el.innerHTML = '<pre><code class="language-zaehler">a\nb\nc\n</code></pre>';
    await runChain(workbench, el, apiContext());
    expect(el.innerHTML).toBe('<div class="block-language-zaehler">3</div>');

    plugin.unload();
    expect(workbench.postProcessors.hasCodeBlock('zaehler')).toBe(false);
  });

  it('rendert mit MarkdownRenderer.render und entlädt Kinder mit der Komponente', async () => {
    const { app, plugin } = await setup();
    const unloaded = vi.fn();
    plugin.registerMarkdownPostProcessor((el, ctx) => {
      const child = new MarkdownRenderChild(el);
      child.onunload = unloaded;
      ctx.addChild(child);
    });
    const component = new Component();
    component.load();
    const el = document.createElement('div');
    await MarkdownRenderer.render(
      app,
      '**fett** und [[Da]] und [[Fehlt]]',
      el,
      'Notiz.md',
      component,
    );

    expect(el.querySelector('strong')?.textContent).toBe('fett');
    const links = [...el.querySelectorAll('a.internal-link')];
    expect(links.map((link) => link.classList.contains('is-unresolved'))).toEqual([false, true]);
    component.unload();
    expect(unloaded).toHaveBeenCalledOnce();
    expect(isComponentLoaded(component)).toBe(false);
  });

  it('meldet statische Post-Processor an und wieder ab', async () => {
    const { workbench } = await setup();
    const processor = vi.fn();
    MarkdownPreviewRenderer.registerPostProcessor(processor);
    expect(workbench.postProcessors.list()).toHaveLength(1);
    MarkdownPreviewRenderer.unregisterPostProcessor(processor);
    expect(workbench.postProcessors.list()).toHaveLength(0);
  });

  it('schickt mit postProcess fertiges HTML durch die Kette, aber nie zweimal', async () => {
    const { app, plugin } = await setup();
    const seen: string[] = [];
    plugin.registerMarkdownPostProcessor((el) => void seen.push(el.textContent ?? ''));
    const component = new Component();
    const context = (el: HTMLElement) => ({
      docId: 'pdf',
      sourcePath: 'Notiz.md',
      frontmatter: {},
      addChild: vi.fn(),
      getSectionInfo: () => null,
      el,
    });

    const own = document.createElement('div');
    own.textContent = 'eigen';
    await MarkdownRenderer.postProcess(app, context(own));
    expect(seen).toEqual(['eigen']);

    // Wie Better Export PDF: ein Objekt statt eines Elements nimmt die Blöcke entgegen.
    seen.length = 0;
    const target = document.createElement('div');
    const receiver = { appendChild: (el: HTMLElement) => target.append(...el.children) };
    await MarkdownRenderer.render(app, 'Text', receiver as never, 'Notiz.md', component);
    const before = seen.length;
    expect(before).toBeGreaterThan(0);
    await MarkdownRenderer.postProcess(app, context(target));
    expect(seen).toHaveLength(before);
  });
});
