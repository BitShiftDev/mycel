import { currentLanguage, t } from '@mycel/i18n';
import { sanitizeSvg } from '@mycel/markdown';
import type { ExternalLibraries } from '../libraries/external-libraries';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import type { RenderChild } from '../markdown/post-processors';

export interface PrintDocumentOptions {
  readonly renderer: MarkdownRenderService;
  readonly libraries: ExternalLibraries;
  readonly document: Document;
  readonly title: string;
  readonly markdown: string;
  /** Pfad der Notiz, von der aus Links und Bilder aufgelöst werden. */
  readonly sourcePath: string;
}

/** Hebt auf, was nur am Bildschirm Sinn hat, und sorgt für saubere Umbrüche. */
const PRINT_CSS = `
@page { size: A4; margin: 18mm 17mm 20mm; }
html, body { height: auto !important; overflow: visible !important; background: none !important; }
body { display: block !important; margin: 0; }
.markdown-preview-view { height: auto; overflow: visible; font-size: 11pt; line-height: 1.5; }
.markdown-preview-view * { animation: none !important; transition: none !important; }
.markdown-rendered :is(h1, h2, h3, h4, h5, h6) { break-after: avoid; }
.markdown-rendered :is(tr, img, svg, .callout-title, .mermaid, mjx-container) { break-inside: avoid; }
.markdown-rendered thead { display: table-header-group; }
.markdown-rendered pre, .markdown-rendered pre > code { overflow: visible; white-space: pre-wrap; overflow-wrap: anywhere; }
.markdown-rendered table { max-width: 100%; }
.markdown-rendered :is(img, svg) { max-width: 100%; height: auto; }
.drawio-svg { box-shadow: none; }
.markdown-rendered p { orphans: 3; widows: 3; }
`;

/** Bedienelemente und Hüllen, die auf Papier nichts zu suchen haben. */
const SCREEN_ONLY =
  '.mod-frontmatter, .copy-code-button, .callout-fold, .pdf-toolbar, .drawio-status, script, iframe';

function escapeAttribute(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** Stylesheets der App, auch die eines Themes und die Zeichen von MathJax. */
function stylesOf(document: Document): string {
  const styles = document.head.querySelectorAll<HTMLLinkElement | HTMLStyleElement>(
    'link[rel="stylesheet"], style',
  );
  return [...styles]
    .map((el) =>
      el.tagName === 'LINK'
        ? `<link rel="stylesheet" href="${escapeAttribute((el as HTMLLinkElement).href)}">`
        : // Ein `</style>` im Text beendete das Element zu früh.
          `<style>${(el.textContent ?? '').replace(/<\/style/gi, '<\\/style')}</style>`,
    )
    .join('\n');
}

/** Diagramme mit den Farben der dunklen Oberfläche wären auf Papier kaum zu lesen. */
async function redrawDiagrams(root: HTMLElement, libraries: ExternalLibraries): Promise<void> {
  const diagrams = [...root.querySelectorAll<HTMLElement>('.mermaid[data-source]:not(.mod-error)')];
  if (diagrams.length === 0) return;
  const mermaid = await libraries.loadMermaid();
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    theme: 'neutral',
  });
  for (const [index, el] of diagrams.entries()) {
    const { svg } = await mermaid.render(`mycel-print-${index}`, el.dataset['source'] ?? '');
    el.replaceChildren(sanitizeSvg(svg, el.ownerDocument));
    // Sonst zeichnete `refreshTheme` sie gleich wieder um.
    delete el.dataset['source'];
  }
  await libraries.refreshTheme();
}

async function blobToDataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error(t('files.imageUnreadable')));
    reader.readAsDataURL(blob);
  });
}

/** Macht den gerenderten Inhalt unabhängig vom Fenster, in dem er entstanden ist. */
async function detach(root: HTMLElement): Promise<void> {
  const document = root.ownerDocument;
  for (const callout of root.querySelectorAll('.callout.is-collapsed')) {
    callout.classList.remove('is-collapsed');
  }
  // Ein PDF oder eine Tonspur lässt sich nicht mitdrucken; der Name sagt, was hier steht.
  for (const embed of root.querySelectorAll('.pdf-embed, audio, video')) {
    const holder = embed.closest('.internal-embed') ?? embed;
    const name = document.createElement('p');
    const source = holder.getAttribute('src') ?? holder.getAttribute('alt') ?? t('files.file');
    name.textContent = `[${decodeURI(source)}]`;
    holder.replaceWith(name);
  }
  // Vom Diagramm nur das Bild, in ganzer Breite statt im Rollbereich.
  for (const container of root.querySelectorAll('.drawio-container')) {
    const svg = container.querySelector('svg.drawio-svg');
    if (svg) container.replaceWith(svg);
  }
  for (const canvas of root.querySelectorAll('canvas')) {
    const image = document.createElement('img');
    image.src = canvas.toDataURL();
    image.width = canvas.clientWidth || canvas.width;
    canvas.replaceWith(image);
  }
  for (const el of root.querySelectorAll(SCREEN_ONLY)) el.remove();
  for (const box of root.querySelectorAll<HTMLInputElement>('input')) {
    box.toggleAttribute('checked', box.checked);
  }
  // Links in den Vault führen aus einem PDF heraus nirgends hin.
  for (const link of root.querySelectorAll('a[href]')) {
    if (!/^(?:https?:|mailto:|#)/i.test(link.getAttribute('href') ?? '')) {
      link.removeAttribute('href');
    }
  }
  await Promise.all(
    [...root.querySelectorAll('img')].map(async (image) => {
      image.removeAttribute('loading');
      if (image.src.startsWith('blob:')) {
        image.src = await blobToDataUrl(image.src).catch(() => image.src);
      }
    }),
  );
}

/**
 * Baut aus einer Notiz eine eigenständige Seite zum Drucken: gerendert wie in der Leseansicht,
 * aber hell, mit aufgeklappten Callouts und ohne Bedienelemente.
 */
export async function buildPrintDocument(options: PrintDocumentOptions): Promise<string> {
  const { renderer, libraries, document, title, markdown, sourcePath } = options;
  const children: RenderChild[] = [];
  const stage = document.createElement('div');
  stage.className = 'markdown-preview-view markdown-rendered mycel-print-stage';
  // Muss im Dokument hängen, damit Diagramme ihre Beschriftungen messen können.
  stage.style.cssText = 'position:fixed;left:-10000px;top:0;width:680px;height:auto';
  stage.setAttribute('aria-hidden', 'true');
  document.body.append(stage);
  try {
    await renderer.render(markdown, stage, sourcePath, {
      addChild(child) {
        children.push(child);
        child.load();
      },
    });
    await redrawDiagrams(stage, libraries);
    await detach(stage);
    libraries.flushMath();
    const classes = [...document.body.classList].filter((name) => name !== 'theme-dark');
    return [
      '<!doctype html>',
      `<html lang="${escapeAttribute(document.documentElement.lang || currentLanguage())}"><head>`,
      '<meta charset="utf-8">',
      // Die Seite braucht keine Skripte und soll auch keine ausführen.
      `<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'; connect-src 'none'">`,
      `<title>${escapeAttribute(title)}</title>`,
      stylesOf(document),
      `<style>${PRINT_CSS}</style>`,
      `</head><body class="${escapeAttribute([...new Set([...classes, 'theme-light'])].join(' '))}">`,
      `<main class="markdown-preview-view markdown-rendered">${stage.innerHTML}</main>`,
      '</body></html>',
    ].join('\n');
  } finally {
    for (const child of children) child.unload();
    stage.remove();
  }
}
