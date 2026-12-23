import { t } from '@mycel/i18n';
import { describeError } from '@mycel/core';
import {
  CANVAS_EXTENSION,
  CANVAS_VIEW_TYPE,
  CanvasView,
  createCanvasFile,
  followCanvasRenames,
  showNotice,
  type CanvasBoard,
  type Workspace,
} from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { addRibbonAction } from '../workspace/ribbon-action';

/** ID wie beim gleichnamigen Befehl, den Plugins per `executeCommandById` aufrufen. */
export const NEW_CANVAS_COMMAND = 'canvas:new-file';

/** Befehle für das aktive Canvas; sichtbar sind dieselben Aktionen auf der Fläche selbst. */
const BOARD_COMMANDS: readonly (readonly [
  id: string,
  name: string,
  icon: string,
  run: (board: CanvasBoard) => unknown,
])[] = [
  ['canvas:new-card', t('commands.canvasAddText'), 'sticky-note', (board) => board.addTextCard()],
  ['canvas:add-file', t('commands.canvasAddFile'), 'file-plus', (board) => board.addFileCard()],
  ['canvas:add-link', t('commands.canvasAddLink'), 'globe', (board) => board.addLinkCard()],
  ['canvas:group-selection', t('commands.canvasGroup'), 'group', (board) => board.groupSelection()],
  ['canvas:zoom-to-fit', t('commands.canvasFit'), 'maximize', (board) => board.zoomToFit()],
];

/**
 * Canvas als internes Plugin (Bauplan 5, P4; Format JSON Canvas): öffnet `.canvas`-Dateien, legt
 * neue über Befehl und Ribbon-Knopf an und zieht umbenannte Dateien in den Karten nach. Die View
 * ist reines DOM aus API v2; Angular rendert nicht hinein (Bauplan 4.1, Regel 3).
 */
export const canvasPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;

  const activeBoard = (): CanvasBoard | null => {
    const view = workspace?.activeLeaf?.view;
    if (!(view instanceof CanvasView)) return null;
    const board = view.controller?.board;
    return board && !board.isReadOnly ? board : null;
  };

  return {
    id: 'canvas',
    load({ workbench, vault, disposables }) {
      workspace = null;
      disposables.add(
        workbench.views.register(CANVAS_VIEW_TYPE, (leaf) => {
          // Der Renderer kommt vom Editor-Plugin; Views entstehen erst, wenn alle geladen sind.
          const renderer = workbench.markdownRenderer;
          if (!renderer) throw new Error(t('canvas.needsRenderer'));
          return new CanvasView(leaf, { renderer, keymap: workbench.keymap });
        }),
      );
      disposables.add(workbench.views.registerExtensions([CANVAS_EXTENSION], CANVAS_VIEW_TYPE));

      const create = async () => {
        const current = workspace;
        if (!current) return;
        try {
          const file = await createCanvasFile(vault);
          await current.openFile(file.path, 'tab');
        } catch (error) {
          console.error('Canvas ließ sich nicht anlegen:', error);
          showNotice(
            workbench.document,
            t('canvas.createFailed', { reason: describeError(error) }),
          );
        }
      };
      disposables.add(
        workbench.commands.register({
          id: NEW_CANVAS_COMMAND,
          name: t('commands.newCanvas'),
          icon: 'layout-dashboard',
          isEnabled: () => workspace !== null,
          run: () => void create(),
        }),
      );
      disposables.add(
        addRibbonAction(workbench, {
          icon: 'layout-dashboard',
          label: t('commands.newCanvas'),
          commandId: NEW_CANVAS_COMMAND,
          run: () => void create(),
        }),
      );
      for (const [id, name, icon, run] of BOARD_COMMANDS) {
        disposables.add(
          workbench.commands.register({
            id,
            name: `Canvas: ${name}`,
            icon,
            isEnabled: () => activeBoard() !== null,
            run: () => {
              const board = activeBoard();
              if (board) void run(board);
            },
          }),
        );
      }
      disposables.add(
        followCanvasRenames(vault, (path) =>
          (workspace?.getLeavesOfType(CANVAS_VIEW_TYPE) ?? []).some(
            (leaf) => leaf.getViewState().state?.['file'] === path,
          ),
        ),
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
