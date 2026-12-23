import { createDrawioEmbed, DRAWIO_EXTENSION, DRAWIO_VIEW_TYPE, DrawioView } from '@mycel/api-v2';
import type { CorePluginContext } from '../session/core-plugin';
import { showError } from '../workspace/offer-undo';

/** `.drawio`-Dateien ansehen, im eigenen Tab und eingebettet in Notizen. */
export function registerDrawio({ workbench, vault, disposables }: CorePluginContext): void {
  const { systemShell, markdownRenderer: renderer } = workbench;
  disposables.add(
    workbench.views.register(
      DRAWIO_VIEW_TYPE,
      (leaf) =>
        new DrawioView(leaf, {
          vault,
          icons: workbench.icons,
          openExternally: systemShell
            ? (file) =>
                void systemShell
                  .openWithDefaultApp(file.path)
                  .catch((error: unknown) =>
                    showError(
                      workbench.document,
                      'Öffnen mit dem Standardprogramm ist gescheitert',
                      error,
                    ),
                  )
            : undefined,
        }),
    ),
  );
  disposables.add(workbench.views.registerExtensions([DRAWIO_EXTENSION], DRAWIO_VIEW_TYPE));
  if (!renderer) return;
  disposables.add(
    renderer.registerFileEmbed(DRAWIO_EXTENSION, (embed, file, subpath, section) =>
      createDrawioEmbed(embed, file, subpath, section, renderer),
    ),
  );
}
