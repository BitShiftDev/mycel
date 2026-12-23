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
  const build = (title = 'Zettel') =>
    buildPrintDocument({
      renderer,
      libraries: libraries as unknown as ExternalLibraries,
      document,
      title,
      markdown: '',
      sourcePath: 'Zettel.md',
    });
  return { build, unload, mermaid, libraries };
}

it('baut eine helle Seite mit den Stilen der App und räumt danach auf', async () => {
  document.body.className = 'theme-dark mycel-design';
  document.head.innerHTML = '<style>.a { color: inherit; }</style>';
  const { build, unload, libraries } = setup('<h1>Hallo</h1>');
  const page = await build('<b>"Zettel"</b>');
  expect(page).toContain('<title>&lt;b>&quot;Zettel&quot;&lt;/b></title>');
  expect(page).toContain('<body class="mycel-design theme-light">');
  expect(page).toContain('<style>.a { color: inherit; }</style>');
  expect(page).toContain(
    '<main class="markdown-preview-view markdown-rendered"><h1>Hallo</h1></main>',
  );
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
  const main = page.slice(page.indexOf('<main'));
  expect(main).not.toMatch(/is-collapsed|callout-fold|copy-code-button|pdf-embed/);
  expect(main).toContain('<div class="callout-content">Antwort</div>');
  expect(main).toContain('<a class="internal-link">N</a><a href="https://example.com">W</a>');
  expect(main).toContain('<p>[Skript A.pdf]</p>');
});

it('zeichnet Diagramme für helles Papier und stellt danach das Theme wieder her', async () => {
  const { build, mermaid, libraries } = setup('<div class="mermaid" data-source="graph LR"></div>');
  const page = await build();
  expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({ theme: 'neutral' }));
  expect(page).toMatch(/<div class="mermaid"><svg/);
  expect(libraries.refreshTheme).toHaveBeenCalledOnce();
});
