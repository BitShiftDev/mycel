// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry } from '../markdown/post-processors';
import { codeTokens } from './code-tokens';
import { ExternalLibraries } from './external-libraries';

type Globals = Window & {
  MathJax?: unknown;
  mermaid?: unknown;
  Prism?: unknown;
  pdfjsLib?: unknown;
};

/** Ersetzt die Skripte durch kleine Nachbauten und merkt sich, was geladen wurde. */
function setup(fail: (url: string) => boolean = () => false) {
  const loaded: string[] = [];
  const view = window as Globals;
  const highlighted: string[] = [];
  const configs: unknown[] = [];
  const rendered: string[] = [];
  let stylesheet: HTMLStyleElement | null = null;
  const ranges: [number, number, number, string][] = [
    [0x20, 0x7f, 3, 'mo'],
    [0x2100, 0x214f, 0, 'mi'],
  ];
  const loadScript = vi.fn(async (url: string) => {
    if (fail(url)) throw new Error('fehlt');
    loaded.push(url.replace('app:/vendor/', ''));
    if (url.endsWith('tex-chtml-full.js')) {
      view.MathJax = {
        _: { core: { MmlTree: { OperatorDictionary: { RANGES: ranges } } } },
        startup: { promise: Promise.resolve() },
        tex2chtml: (source: string) => {
          rendered.push(source);
          const el = document.createElement('mjx-container');
          el.textContent = `[${source}]`;
          return el;
        },
        // Wie MathJax mit `adaptiveCSS`: beim ersten Mal Text, danach `insertRule` in dasselbe
        // Element, je Formel eine Regel.
        chtmlStylesheet: () => {
          if (!stylesheet) {
            stylesheet = document.createElement('style');
            stylesheet.textContent = 'mjx-container { line-height: 0; }';
            rendered.length = 0;
            return stylesheet;
          }
          for (const source of rendered.splice(0)) {
            stylesheet.sheet?.insertRule(`mjx-c[data-tex="${source}"] { padding: 0px; }`);
          }
          return stylesheet;
        },
      };
    } else if (url.endsWith('mermaid.min.js')) {
      view.mermaid = {
        initialize: (config: unknown) => configs.push(config),
        render: async (_id: string, source: string) => {
          if (source === 'kaputt') throw new Error('Syntaxfehler');
          return { svg: `<svg><text>${source}</text><script></script></svg>` };
        },
      };
    } else if (url.endsWith('prism-core.min.js')) {
      view.Prism = {
        languages: { javascript: {}, js: {}, extend: () => {} },
        tokenize: () => [{ type: 'keyword', content: 'let', length: 3 }, ' x'],
        highlightElement: (el: Element) => highlighted.push(el.textContent ?? ''),
      };
    }
  });
  const libraries = new ExternalLibraries({
    document,
    baseUrl: 'app:/vendor/',
    loadScript,
    onError: () => {},
  });
  return { libraries, loaded, loadScript, highlighted, configs, ranges };
}

afterEach(() => {
  const view = window as Globals;
  delete view.MathJax;
  delete view.mermaid;
  delete view.Prism;
  delete view.pdfjsLib;
  document.head.replaceChildren();
  document.body.replaceChildren();
});

describe('ExternalLibraries', () => {
  it('lädt MathJax einmal, füllt Platzhalter nach und schreibt das Stylesheet', async () => {
    const { libraries, loaded } = setup();
    const el = libraries.renderMath('x^2', false);
    expect(el.textContent).toBe('x^2');
    await libraries.loadMathJax();
    await Promise.resolve();
    expect(el.textContent).toBe('[x^2]');
    expect(el.classList.contains('is-loaded')).toBe(true);
    // Danach sofort fertig, wie `renderMath` es verspricht.
    expect(libraries.renderMath('y', true).textContent).toBe('[y]');
    libraries.flushMath();
    expect(document.head.querySelectorAll('#MJX-CHTML-styles')).toHaveLength(1);
    expect(loaded).toEqual(['mathjax/tex-chtml-full.js']);
  });

  it('übernimmt Regeln, die MathJax später einfügt, in den Text des Stylesheets', async () => {
    const { libraries } = setup();
    await libraries.loadMathJax();
    libraries.renderMath('a', false);
    libraries.flushMath();
    // Zweite Formel nach dem ersten Einhängen: MathJax fügt ihre Regel nur per CSSOM ein.
    libraries.renderMath('b', false);
    libraries.flushMath();
    const styles = document.head.querySelectorAll<HTMLStyleElement>('#MJX-CHTML-styles');
    expect(styles).toHaveLength(1);
    const text = styles[0]?.textContent ?? '';
    expect(text).toContain('line-height: 0');
    // Popouts spiegeln den Text; die Regel muss also dort stehen, nicht nur im CSSOM.
    expect(text).toContain('mjx-c[data-tex="b"]');
  });

  it('füllt beim Laden die Lücken der Unicode-Bereiche, damit `€` keine Formel sprengt', async () => {
    const { libraries, ranges } = setup();
    await libraries.loadMathJax();
    const euro = '€'.codePointAt(0) ?? 0;
    expect(ranges.some(([from, to]) => from <= euro && euro <= to)).toBe(true);
  });

  it('versucht es nach einem Ladefehler erneut und lässt den Quelltext stehen', async () => {
    let broken = true;
    const { libraries } = setup(() => broken);
    const el = document.createElement('span');
    await libraries.fillMath(el, 'z', false);
    expect(el.textContent).toBe('z');
    expect(el.classList.contains('mod-error')).toBe(true);
    broken = false;
    await expect(libraries.loadMathJax()).resolves.toBeDefined();
  });

  it('zeichnet Diagramme ohne Skripte, meldet Fehler und zeichnet bei Themewechsel neu', async () => {
    const { libraries, configs } = setup();
    const good = libraries.diagram('graph', document);
    const bad = libraries.diagram('kaputt', document);
    document.body.append(good, bad);
    await libraries.renderDiagram(good, 'graph');
    expect(good.querySelector('svg text')?.textContent).toBe('graph');
    expect(good.querySelector('script')).toBeNull();
    expect(bad.textContent).toContain('Syntaxfehler');
    expect(bad.querySelector('pre')?.textContent).toBe('kaputt');
    const redraw = vi.fn();
    libraries.onRedraw(redraw);
    await libraries.refreshTheme();
    expect(redraw).toHaveBeenCalledOnce();
    expect(configs).toHaveLength(2);
    expect(libraries.generation()).toBe(1);
  });

  it('färbt bekannte Sprachen und übergeht unbekannte', async () => {
    const { libraries, highlighted } = setup();
    const ready = vi.fn();
    expect(libraries.tokenize('let x', 'js', ready)).toBeNull();
    await libraries.loadPrism();
    await Promise.resolve();
    expect(ready).toHaveBeenCalled();
    expect(libraries.tokenize('let x', 'JS', ready)).toEqual([
      { from: 0, to: 3, className: 'cm-keyword' },
    ]);
    expect(libraries.tokenize('x', 'extend', ready)).toEqual([]);
    const root = document.createElement('div');
    root.innerHTML =
      '<pre><code class="language-js">a</code></pre><pre><code class="language-foo">b</code></pre>';
    await libraries.highlightCodeBlocks(root);
    expect(highlighted).toEqual(['a']);
  });

  it('lädt PDF.js als Modul, setzt den Worker und öffnet Dateien mit den Beilagen', async () => {
    const sources: Record<string, unknown>[] = [];
    const destroy = vi.fn(async () => {});
    const api = {
      GlobalWorkerOptions: { workerSrc: '' },
      getDocument: (source: Record<string, unknown>) => {
        sources.push(source);
        return { promise: Promise.resolve({ numPages: 1 }), destroy };
      },
    };
    let modules: unknown;
    const loadScript = vi.fn(async (_url: string, options?: { module?: boolean }) => {
      modules = options?.module;
      (window as Globals).pdfjsLib = api;
    });
    const libraries = new ExternalLibraries({ document, baseUrl: 'app:/vendor/', loadScript });
    await expect(libraries.loadPdfJs()).resolves.toBe(api);
    const task = await libraries.openPdf(new Uint8Array([1]), document);
    // Excalidraw schließt seine PDFs so, PDF.js selbst bietet das am Dokument nicht mehr an.
    await (await task.promise).destroy?.();
    expect(destroy).toHaveBeenCalledOnce();
    expect(loadScript).toHaveBeenCalledOnce();
    expect(modules).toBe(true);
    expect(api.GlobalWorkerOptions.workerSrc).toBe('app:/vendor/pdfjs/pdf.worker.min.mjs');
    expect(sources[0]).toMatchObject({
      ownerDocument: document,
      cMapUrl: 'app:/vendor/pdfjs/cmaps/',
      standardFontDataUrl: 'app:/vendor/pdfjs/standard_fonts/',
      wasmUrl: 'app:/vendor/pdfjs/wasm/',
      enableXfa: false,
    });
  });

  it('meldet, wenn sich PDF.js nicht starten lässt, und versucht es erneut', async () => {
    const loadScript = vi.fn(async () => {});
    const libraries = new ExternalLibraries({ document, loadScript });
    await expect(libraries.loadPdfJs()).rejects.toThrow('PDF.js');
    await expect(libraries.loadPdfJs()).rejects.toThrow('PDF.js');
    expect(loadScript).toHaveBeenCalledTimes(2);
  });

  it('rechnet verschachtelte Tokens in Bereiche um', () => {
    expect(
      codeTokens([
        'ab',
        {
          type: 'tag',
          length: 3,
          content: [{ type: 'punctuation', length: 1, content: '<' }, 'xy'],
        },
        { type: 'unbekannt', alias: 'string', length: 1, content: '"' },
      ]),
    ).toEqual([
      { from: 2, to: 5, className: 'cm-tag' },
      { from: 2, to: 3, className: 'cm-punctuation' },
      { from: 5, to: 6, className: 'cm-string' },
    ]);
  });
});

describe('Leseansicht mit Bibliotheken', () => {
  async function render(markdown: string, postProcessors = new PostProcessorRegistry()) {
    const vault = new Vault(new MemoryVaultAdapter({}));
    await vault.load();
    const metadataCache = new MetadataCache(vault, {
      parser: { parse: async (text) => extractMetadata(text) },
    });
    const parts = setup();
    const service = new MarkdownRenderService({
      vault,
      metadataCache,
      postProcessors,
      libraries: parts.libraries,
    });
    const el = document.createElement('div');
    document.body.append(el);
    await service.render(markdown, el, 'a.md', { addChild: () => {} });
    return { el, ...parts };
  }

  it('setzt Formeln, Diagramme und Farben ein', async () => {
    const { el, highlighted } = await render('$a$\n\n```mermaid\ngraph\n```\n\n```js\nlet\n```');
    expect(el.querySelector('.math mjx-container')?.textContent).toBe('[a]');
    expect(el.querySelector('.mermaid svg')).not.toBeNull();
    expect(highlighted).toEqual(['let\n']);
  });

  it('überlässt Mermaid einem Plugin, das die Sprache selbst rendert', async () => {
    const registry = new PostProcessorRegistry();
    registry.registerCodeBlock('mermaid', (source, target) => {
      target.textContent = `eigen:${source}`;
    });
    const { el, loaded } = await render('```mermaid\ng\n```', registry);
    expect(el.textContent).toContain('eigen:g');
    expect(loaded).toEqual([]);
  });

  it('lädt ohne Formeln und Code nichts', async () => {
    const { loaded } = await render('Nur Text.');
    expect(loaded).toEqual([]);
  });
});
