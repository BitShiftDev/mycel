// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  DuplicateCodeBlockError,
  PostProcessorRegistry,
  type PostProcessorContext,
} from './post-processors';

const context: PostProcessorContext = {
  docId: 'doc',
  sourcePath: 'Notiz.md',
  frontmatter: null,
  containerEl: document.createElement('div'),
  addChild: () => undefined,
  getSectionInfo: () => null,
};

describe('PostProcessorRegistry', () => {
  it('ordnet nach sortOrder und bei Gleichstand nach Anmeldung', () => {
    const registry = new PostProcessorRegistry();
    const calls: string[] = [];
    registry.register(() => void calls.push('b'), 5);
    registry.register(() => void calls.push('a'), -1);
    registry.register(() => void calls.push('c'), 5);
    for (const processor of registry.list()) void processor(document.createElement('div'), context);
    expect(calls).toEqual(['a', 'b', 'c']);
  });

  it('meldet Post-Processor wieder ab', () => {
    const registry = new PostProcessorRegistry();
    registry.register(() => undefined).dispose();
    expect(registry.list()).toEqual([]);
  });

  it('ersetzt Codeblöcke einer Sprache und gibt den Quelltext ohne Umbruch am Ende', async () => {
    const registry = new PostProcessorRegistry();
    const handler = vi.fn((source: string, el: HTMLElement) => {
      el.textContent = source.toUpperCase();
    });
    registry.registerCodeBlock('Mermaid', handler);
    const el = document.createElement('div');
    el.innerHTML =
      '<pre class="language-mermaid"><code class="language-mermaid">graph\n</code></pre>' +
      '<pre><code class="language-js">x\n</code></pre>';

    for (const processor of registry.list()) await processor(el, context);

    expect(handler).toHaveBeenCalledWith('graph', expect.any(HTMLElement), context);
    expect(el.querySelector('.block-language-mermaid')?.textContent).toBe('GRAPH');
    expect(el.querySelector('code.language-js')).not.toBeNull();
    expect(registry.hasCodeBlock('mermaid')).toBe(true);
  });

  it('erlaubt je Sprache nur einen Handler, bis er abgemeldet ist', () => {
    const registry = new PostProcessorRegistry();
    const registration = registry.registerCodeBlock('dataview', () => undefined);
    expect(() => registry.registerCodeBlock('DataView', () => undefined)).toThrow(
      DuplicateCodeBlockError,
    );
    registration.dispose();
    expect(registry.hasCodeBlock('dataview')).toBe(false);
    expect(registry.list()).toEqual([]);
    expect(() => registry.registerCodeBlock('dataview', () => undefined)).not.toThrow();
  });

  it('meldet gesammelt, wenn Sprachen dazukommen oder wegfallen', () => {
    vi.useFakeTimers();
    const registry = new PostProcessorRegistry();
    const changed = vi.fn();
    const subscription = registry.onCodeBlocksChange(changed);
    registry.register(() => undefined).dispose();
    vi.runAllTimers();
    expect(changed).not.toHaveBeenCalled();
    const registration = registry.registerCodeBlock('tasks', () => undefined);
    registry.registerCodeBlock('dataview', () => undefined);
    vi.runAllTimers();
    expect(changed).toHaveBeenCalledTimes(1);
    registration.dispose();
    vi.runAllTimers();
    expect(changed).toHaveBeenCalledTimes(2);
    subscription.dispose();
    registry.registerCodeBlock('tasks', () => undefined);
    vi.runAllTimers();
    expect(changed).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
