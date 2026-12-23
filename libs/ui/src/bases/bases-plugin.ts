import { t } from '@mycel/i18n';
import { describeError } from '@mycel/core';
import {
  BASE_EXTENSION,
  BASES_VIEW_TYPE,
  BaseFileView,
  createBaseCodeBlock,
  createBaseEmbed,
  createBaseFile,
  createBasesEnvironment,
  showNotice,
  type Workspace,
} from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { addRibbonAction } from '../workspace/ribbon-action';

/** ID wie beim gleichnamigen Befehl, den Plugins per `executeCommandById` aufrufen. */
export const NEW_BASE_COMMAND = 'bases:new-file';

/**
 * Bases als internes Plugin (Bauplan 5, P5): öffnet `.base`-Dateien als Datenbank-Ansicht, zeigt
 * `![[x.base]]` und Codeblöcke ```` ```base ```` in gerendertem Markdown und legt neue Bases an.
 * Die Oberfläche ist reines DOM aus API v2; Angular rendert nicht hinein (Bauplan 4.1, Regel 3).
 */
export const basesPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;

  const activeView = (): BaseFileView | null => {
    const view = workspace?.activeLeaf?.view;
    return view instanceof BaseFileView ? view : null;
  };

  return {
    id: 'bases',
    load({ workbench, vault, metadataCache, disposables }) {
      workspace = null;
      // Der Renderer kommt vom Editor-Plugin, das vorher lädt.
      const renderer = workbench.markdownRenderer;
      if (!renderer) throw new Error(t('bases.needsRenderer'));
      const env = createBasesEnvironment({
        vault,
        metadataCache,
        properties: () => workbench.properties,
      });
      const options = { renderer, env };
      disposables.add(
        workbench.views.register(BASES_VIEW_TYPE, (leaf) => new BaseFileView(leaf, options)),
      );
      disposables.add(workbench.views.registerExtensions([BASE_EXTENSION], BASES_VIEW_TYPE));
      disposables.add(
        renderer.registerFileEmbed(BASE_EXTENSION, (embed, file, subpath, context) =>
          createBaseEmbed(embed, file, subpath, context, options),
        ),
      );
      disposables.add(
        workbench.postProcessors.registerCodeBlock('base', (source, el, context) =>
          createBaseCodeBlock(source, el, context, options),
        ),
      );

      /** Neue Base neben der aktiven Datei, sonst im Stamm. */
      const create = async () => {
        const current = workspace;
        if (!current) return;
        try {
          const path = current.activeLeaf?.view?.getState()['file'];
          const active = typeof path === 'string' ? vault.getFile(path) : null;
          const file = await createBaseFile(vault, active?.parent ?? vault.root);
          await current.openFile(file.path, 'tab');
        } catch (error) {
          console.error('Base ließ sich nicht anlegen:', error);
          showNotice(workbench.document, t('bases.createFailed', { reason: describeError(error) }));
        }
      };
      disposables.add(
        workbench.commands.register({
          id: NEW_BASE_COMMAND,
          name: t('commands.newBase'),
          icon: 'table',
          isEnabled: () => workspace !== null,
          run: () => void create(),
        }),
      );
      disposables.add(
        addRibbonAction(workbench, {
          icon: 'table',
          label: t('commands.newBase'),
          commandId: NEW_BASE_COMMAND,
          run: () => void create(),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: 'bases:toggle-source',
          name: t('commands.toggleBaseSource'),
          icon: 'code-xml',
          isEnabled: () => Boolean(activeView()?.viewer),
          run: () => activeView()?.viewer?.toggleSource(),
        }),
      );
      disposables.add(() => {
        workspace = null;
      });
    },
    onLayoutReady(current) {
      workspace = current;
    },
  };
})();
