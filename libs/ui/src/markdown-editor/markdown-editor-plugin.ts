import { t } from '@mycel/i18n';
import {
  createLinkOpener,
  FoldStore,
  MARKDOWN_VIEW_TYPE,
  MarkdownRenderService,
  MarkdownView,
  Properties,
  type Workspace,
} from '@mycel/api-v2';
import { resourceUrl, type MetadataCache, type Vault, type VaultFile } from '@mycel/core';
import type { CorePlugin } from '../session/core-plugin';
import { saveErrorNotices } from './save-error-notices';

/**
 * Öffnet `.md`-Dateien im Editor mit Live Preview (Bauplan 5, P1) und in der Leseansicht
 * (Bauplan 5, P2). Die View selbst ist reines DOM aus API v2; Angular rendert nicht hinein
 * (Bauplan 4.1, Regel 3).
 *
 * Der Renderer steht auch Plugins zur Verfügung (`MarkdownRenderer.render`), die
 * Post-Processor-Kette liegt an der Workbench. Ebenso die Eigenschaften (Bauplan 5, P4), die der
 * Editor über dem Text zeigt.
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

  /** Aktiver Editor mit Datei, in dem sich eine Eigenschaft anlegen lässt. */
  const activeFileView = (): MarkdownView | null => {
    const view = activeMarkdownView();
    return view?.file ? view : null;
  };

  return {
    id: 'markdown-editor',
    load(context) {
      workspace = null;
      vault = context.vault;
      metadataCache = context.metadataCache;
      const { workbench, disposables } = context;
      const { resourceBase } = context.info;
      const service = new MarkdownRenderService({
        vault: context.vault,
        metadataCache: context.metadataCache,
        postProcessors: workbench.postProcessors,
        icons: workbench.icons,
        libraries: workbench.libraries,
        // Links in der Leseansicht melden Hover an die Seitenvorschau.
        hoverLinks: workbench.hoverLinks,
        // Bilder, Audio und Video lädt Chromium über das Protokoll des Main-Prozesses, statt sie
        // erst ganz in den Speicher zu holen. Liefert es eine Datei nicht aus, etwa hinter einem
        // symbolischen Link aus dem Vault hinaus, bleibt es wie ohne Protokoll bei der Blob-URL.
        ...(resourceBase === undefined
          ? {}
          : {
              resourceUrl: async (file: VaultFile) => {
                const url = resourceUrl(resourceBase, file.path, file.stat.mtime);
                const served = await fetch(url, { method: 'HEAD' }).then(
                  (response) => response.ok,
                  () => false,
                );
                return served ? { url } : null;
              },
            }),
      });
      renderer = service;
      disposables.add(workbench.provideMarkdownRenderer(service));
      const properties = new Properties({
        config: workbench.appearance.config,
        metadataCache: context.metadataCache,
      });
      disposables.add(() => properties.dispose());
      disposables.add(workbench.provideProperties(properties));
      // Die Faltung ist ein Zustand des Geräts, kein Inhalt: im Profil je Vault, nicht im Vault.
      const folds = new FoldStore({
        vault: context.vault,
        storage: localStorageOf(workbench.document),
        key: `mycel.folds:${context.info.root}`,
      });
      disposables.add(() => folds.dispose());
      disposables.add(workbench.provideFolds(folds));
      const onSaveError = saveErrorNotices();
      disposables.add(
        workbench.views.register(
          MARKDOWN_VIEW_TYPE,
          (leaf) =>
            new MarkdownView(leaf, context.vault, {
              renderer: service,
              extensions: workbench.editorExtensions,
              suggests: workbench.editorSuggests,
              contextMenu: workbench.editorContextMenu,
              properties,
              folds,
              onSaveError,
            }),
        ),
      );
      disposables.add(workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE));
      disposables.add(
        workbench.commands.register({
          id: 'markdown:toggle-preview',
          name: t('commands.toggleReadingView'),
          icon: 'book-open',
          // Am Befehl statt am Editor: So gilt es auch, wenn der Fokus gerade woanders liegt.
          hotkeys: [{ modifiers: ['Mod'], key: 'E' }],
          isEnabled: () => activeMarkdownView() !== null,
          run: () => {
            void activeMarkdownView()
              ?.toggleMode()
              .catch((error: unknown) => console.error('Umschalten fehlgeschlagen:', error));
          },
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: 'editor:insert-table',
          name: t('commands.insertTable'),
          icon: 'table',
          isEnabled: () => {
            const view = activeFileView();
            return view !== null && view.getMode() === 'source';
          },
          run: () =>
            void activeFileView()
              ?.insertTable()
              .catch((error: unknown) => console.error('Tabelle einfügen fehlgeschlagen:', error)),
        }),
      );
      // Falten (Bauplan 6.2, Stufe 3: `app.foldManager`); IDs wie im Vorbild, damit Kürzel aus
      // `hotkeys.json` greifen. Ohne feste Kürzel: Die Vorlagen von CodeMirror (Strg+Umschalt+[)
      // liegen auf deutschen Tastaturen auf AltGr, der Pfeil am Rand ist der sichtbare Weg.
      const inEditor = () => {
        const view = activeMarkdownView();
        return view !== null && view.getMode() === 'source';
      };
      disposables.add(
        workbench.commands.register({
          id: 'editor:toggle-fold',
          name: t('commands.toggleFold'),
          icon: 'chevrons-down-up',
          isEnabled: inEditor,
          run: () => void activeMarkdownView()?.toggleFold().catch(reportFoldError),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: 'editor:fold-all',
          name: t('commands.foldAll'),
          icon: 'chevrons-down-up',
          isEnabled: inEditor,
          run: () => void activeMarkdownView()?.foldAll().catch(reportFoldError),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: 'editor:unfold-all',
          name: t('commands.unfoldAll'),
          icon: 'chevrons-up-down',
          isEnabled: inEditor,
          run: () => void activeMarkdownView()?.unfoldAll().catch(reportFoldError),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: 'markdown:add-property',
          name: t('commands.addProperty'),
          icon: 'plus',
          hotkeys: [{ modifiers: ['Mod'], key: ';' }],
          isEnabled: () => properties.documentDisplay === 'visible' && activeFileView() !== null,
          run: () => void activeFileView()?.addProperty(),
        }),
      );
    },
    onLayoutReady(current) {
      workspace = current;
      if (renderer && vault && metadataCache) {
        renderer.linkOpener = createLinkOpener({
          workspace: current,
          vault,
          metadataCache,
          follow: true,
        });
      }
    },
  };
})();

function reportFoldError(error: unknown): void {
  console.error('Falten fehlgeschlagen:', error);
}

/** `localStorage` des Fensters; `null`, wo es gesperrt ist (dann gilt die Faltung bis zum Neustart). */
function localStorageOf(document: Document): Storage | null {
  try {
    return document.defaultView?.localStorage ?? null;
  } catch {
    return null;
  }
}
