import {
  createLinkOpener,
  MARKDOWN_VIEW_TYPE,
  MarkdownRenderService,
  MarkdownView,
  type Workspace,
} from '@mycel/api-v2';
import type { MetadataCache, Vault } from '@mycel/core';
import type { CorePlugin } from '../session/core-plugin';

/**
 * Öffnet `.md`-Dateien im Editor mit Live Preview (Bauplan 5, P1) und in der Leseansicht
 * (Bauplan 5, P2). Die View selbst ist reines DOM aus API v2; Angular rendert nicht hinein
 * (Bauplan 4.1, Regel 3).
 *
 * Der Renderer steht auch Plugins zur Verfügung (`MarkdownRenderer.render`), die
 * Post-Processor-Kette liegt an der Workbench.
 */
export const markdownEditorPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  let renderer: MarkdownRenderService | null = null;
  let vault: Vault | null = null;
  let metadataCache: MetadataCache | null = null;

  const activeMarkdownView = (): MarkdownView | null => {
    const view = workspace?.activeLeaf?.view;
    return view instanceof MarkdownView ? view : null;
  };

  return {
    id: 'markdown-editor',
    load(context) {
      workspace = null;
      vault = context.vault;
      metadataCache = context.metadataCache;
      const { workbench, disposables } = context;
      const service = new MarkdownRenderService({
        vault: context.vault,
        metadataCache: context.metadataCache,
        postProcessors: workbench.postProcessors,
        icons: workbench.icons,
        // Links in der Leseansicht melden Hover an die Seitenvorschau.
        hoverLinks: workbench.hoverLinks,
      });
      renderer = service;
      disposables.add(workbench.provideMarkdownRenderer(service));
      disposables.add(
        workbench.views.register(
          MARKDOWN_VIEW_TYPE,
          (leaf) =>
            new MarkdownView(leaf, context.vault, {
              renderer: service,
              extensions: workbench.editorExtensions,
              suggests: workbench.editorSuggests,
            }),
        ),
      );
      disposables.add(workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE));
      disposables.add(
        workbench.commands.register({
          id: 'markdown:toggle-preview',
          name: 'Leseansicht umschalten',
          icon: 'book-open',
          isEnabled: () => activeMarkdownView() !== null,
          run: () => {
            void activeMarkdownView()
              ?.toggleMode()
              .catch((error: unknown) => console.error('Umschalten fehlgeschlagen:', error));
          },
        }),
      );
    },
    onLayoutReady(current) {
      workspace = current;
      if (renderer && vault && metadataCache) {
        renderer.linkOpener = createLinkOpener({ workspace: current, vault, metadataCache });
      }
    },
  };
})();
