// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { ExternalLibraries } from '../libraries/external-libraries';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import { buildPrintDocument } from './print-document';

afterEach(() => {
  document.body.replaceChildren();
  document.body.className = '';
  document.head.replaceChildren();
});

function setup(html: string) {
  const unload = vi.fn();
  const renderer = {
    render: async (_markdown: string, el: HTMLElement, _path: string, owner: never) => {
      el.innerHTML = html;
      (owner as { addChild(child: object): void }).addChild({ load() {}, unload });
    },
  } as unknown as MarkdownRenderService;
  const mermaid = {
    initialize: vi.fn(),
    render: vi.fn(async () => ({ svg: '<svg xmlns="http://www.w3.org/2000/svg"><g/></svg>' })),
  };
  const libraries = {
    loadMermaid: vi.fn(async () => mermaid),
    refreshTheme: vi.fn(async () => undefined),
    flushMath: vi.fn(),
  };
  const build = async (title = 'Zettel') => {
    const text = await buildPrintDocument({
      renderer,
      libraries: libraries as unknown as ExternalLibraries,
      document,
      title,
      markdown: '',
      sourcePath: 'Zettel.md',
    });
    return new DOMParser().parseFromString(text, 'text/html');
  };
  return { build, unload, mermaid, libraries };
}

it('baut eine helle Seite mit den Stilen der App und räumt danach auf', async () => {
  document.body.className = 'theme-dark mycel-design';
  document.head.innerHTML = '<style>.a { color: inherit; }</style>';
  const { build, unload, libraries } = setup('<h1>Hallo</h1>');
  const page = await build('<b>"Zettel"</b>');
  expect(page.title).toBe('<b>"Zettel"</b>');
  expect(page.body.className).toBe('mycel-design theme-light');
  expect(page.head.textContent).toContain('.a { color: inherit; }');
  expect(page.querySelector('main h1')?.textContent).toBe('Hallo');
  expect(document.querySelector('.mycel-print-stage')).toBeNull();
  expect(unload).toHaveBeenCalledOnce();
  expect(libraries.loadMermaid).not.toHaveBeenCalled();
});

it('klappt Callouts auf, entfernt Bedienelemente und löst Links in den Vault', async () => {
  const { build } = setup(
    '<div class="callout is-collapsed"><div class="callout-title"><i class="callout-fold"></i></div>' +
      '<div class="callout-content">Antwort</div></div>' +
      '<pre><code>x</code><button class="copy-code-button">Kopieren</button></pre>' +
      '<a class="internal-link" href="Notiz">N</a><a href="https://example.com">W</a>' +
      '<span class="internal-embed" src="Skript%20A.pdf"><div class="pdf-embed"></div></span>' +
      '<input type="checkbox">',
  );
  const page = await build();
  const main = page.querySelector('main')!;
  expect(main.querySelector('.is-collapsed, .callout-fold, .copy-code-button')).toBeNull();
  expect([...main.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
    null,
    'https://example.com',
  ]);
  expect(main.textContent).toContain('[Skript A.pdf]');
});

it('zeichnet Diagramme für helles Papier und stellt danach das Theme wieder her', async () => {
  const { build, mermaid, libraries } = setup('<div class="mermaid" data-source="graph LR"></div>');
  const page = await build();
  expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({ theme: 'neutral' }));
  expect(page.querySelector('.mermaid svg')).not.toBeNull();
  expect(libraries.refreshTheme).toHaveBeenCalledOnce();
});
