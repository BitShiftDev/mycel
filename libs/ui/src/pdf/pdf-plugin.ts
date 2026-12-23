import { t } from '@mycel/i18n';
import {
  PDF_EXTENSION,
  PDF_VIEW_TYPE,
  PdfView,
  type PdfViewer,
  type Workspace,
} from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

/** Befehle für das aktive PDF; sichtbar sind dieselben Aktionen in der Werkzeugleiste. */
const VIEWER_COMMANDS: readonly (readonly [
  id: string,
  name: string,
  icon: string,
  run: (viewer: PdfViewer) => unknown,
])[] = [
  ['pdf:next-page', t('commands.pdfNextPage'), 'chevron-right', (viewer) => viewer.nextPage()],
  [
    'pdf:previous-page',
    t('commands.pdfPreviousPage'),
    'chevron-left',
    (viewer) => viewer.previousPage(),
  ],
  ['pdf:zoom-in', t('menu.zoomIn'), 'zoom-in', (viewer) => viewer.zoomIn()],
  ['pdf:zoom-out', t('menu.zoomOut'), 'zoom-out', (viewer) => viewer.zoomOut()],
  [
    'pdf:fit-width',
    t('commands.pdfFitWidth'),
    'maximize',
    (viewer) => viewer.setZoom('page-width'),
  ],
  ['pdf:fit-page', t('commands.pdfFitPage'), 'scan', (viewer) => viewer.setZoom('page-fit')],
  ['pdf:quote', t('commands.pdfQuote'), 'quote', (viewer) => viewer.quoteSelection()],
  ['pdf:copy-page-link', t('commands.pdfCopyLink'), 'link', (viewer) => viewer.copyPageLink()],
];

/**
 * PDF-Ansicht als internes Plugin (Bauplan 5, P4): öffnet `.pdf`-Dateien. Die View ist reines DOM
 * aus API v2; Angular rendert nicht hinein (Bauplan 4.1, Regel 3). Es hält auch die PDFs in der
 * Volltextsuche auf dem Stand.
 */
export const pdfPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  /** Gesetzt in `load`, gerufen in `onLayoutReady`, wenn der Index schon läuft. */
  let startSearch: (() => void) | null = null;

  const activeViewer = (): PdfViewer | null => {
    const view = workspace?.activeLeaf?.view;
    if (!(view instanceof PdfView)) return null;
    const viewer = view.viewer;
    return viewer && viewer.pageCount > 0 ? viewer : null;
  };

  return {
    id: 'pdf',
    load(context) {
      const { workbench, vault, metadataCache, disposables } = context;
      workspace = null;
      startSearch = () =>
        void import('./start-pdf-search')
          .then(({ startPdfSearch }) => startPdfSearch(context))
          .catch((error: unknown) =>
            console.error('PDFs ließen sich nicht in die Suche aufnehmen:', error),
          );
      disposables.add(
        workbench.views.register(
          PDF_VIEW_TYPE,
          (leaf) =>
            new PdfView(leaf, {
              vault,
              metadataCache,
              libraries: workbench.libraries,
              icons: workbench.icons,
            }),
        ),
      );
      disposables.add(workbench.views.registerExtensions([PDF_EXTENSION], PDF_VIEW_TYPE));
      for (const [id, name, icon, run] of VIEWER_COMMANDS) {
        disposables.add(
          workbench.commands.register({
            id,
            name: `PDF: ${name}`,
            icon,
            isEnabled: () => activeViewer() !== null,
            run: () => {
              const viewer = activeViewer();
              if (viewer) void run(viewer);
            },
          }),
        );
      }
      disposables.add(() => {
        workspace = null;
        startSearch = null;
      });
    },
    onLayoutReady(current) {
      workspace = current;
      startSearch?.();
      startSearch = null;
    },
  };
})();
