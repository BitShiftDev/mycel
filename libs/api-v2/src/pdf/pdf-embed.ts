import type { VaultFile } from '@mycel/core';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import type { RenderChild } from '../markdown/post-processors';
import type { ExternalLibraries } from '../libraries/external-libraries';
import { setEmbeddedPdfViewer } from './embedded-pdf-viewer';
import { pdfPageLink, parsePdfSubpath } from './pdf-subpath';
import { PdfViewer } from './pdf-viewer';

export interface PdfEmbedOptions {
  readonly renderer: MarkdownRenderService;
  readonly libraries: ExternalLibraries;
  readonly file: VaultFile;
  /** `#page=3`, `#height=400` oder beides, mit `&` verbunden. */
  readonly subpath: string;
  readonly sourcePath: string;
  readonly onError: (error: unknown) => void;
}

/**
 * `![[Datei.pdf#page=3]]` als kleiner Viewer in der Notiz oder Canvas-Karte (Bauplan 5, P4). Er
 * lädt erst, wenn er in Sichtweite kommt, und wird mit seinem Abschnitt wieder freigegeben.
 */
export function createPdfEmbed(embed: HTMLElement, options: PdfEmbedOptions): RenderChild {
  let viewer: PdfViewer | null = null;
  let observer: IntersectionObserver | null = null;
  return {
    load() {
      const { renderer, file, subpath } = options;
      const target = parsePdfSubpath(subpath);
      const height = target.height ?? Number(embed.getAttribute('height') || 0);
      embed.classList.add('pdf-embed', 'is-loaded');
      if (height > 0) embed.style.setProperty('--pdf-embed-height', `${height}px`);
      embed.replaceChildren();
      const linktext = () => renderer.metadataCache.fileToLinktext(file, options.sourcePath, false);
      viewer = new PdfViewer({
        parentEl: embed,
        libraries: options.libraries,
        icons: renderer.icons,
        embedded: true,
        page: target.page,
        read: () => renderer.vault.readBinary(file),
        name: () => file.name,
        pageLink: (page) => pdfPageLink(linktext(), page),
        openInTab: (page) => {
          void Promise.resolve(
            renderer.linkOpener?.(`${file.path}#page=${page}`, options.sourcePath, 'tab'),
          ).catch(options.onError);
        },
        onError: options.onError,
      });
      setEmbeddedPdfViewer(embed, viewer);
      const view = embed.ownerDocument.defaultView as
        (Window & { IntersectionObserver?: typeof IntersectionObserver }) | null;
      if (!view?.IntersectionObserver) {
        void viewer.load();
        return;
      }
      observer = new view.IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer?.disconnect();
          void viewer?.load();
        },
        { rootMargin: '300px' },
      );
      observer.observe(embed);
    },
    unload() {
      observer?.disconnect();
      viewer?.destroy();
      viewer = null;
      setEmbeddedPdfViewer(embed, null);
    },
  };
}
