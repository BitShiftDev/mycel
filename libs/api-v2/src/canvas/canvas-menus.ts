import { bringToFront, updateEdge, type CanvasEdge, type CanvasNode } from '@mycel/core/canvas';
import { t } from '@mycel/i18n';
import { Menu } from '../menu/menu';
import { isTypingTarget, type CanvasBoard } from './canvas-board';
import { CANVAS_PRESET_COLORS } from './canvas-colors';

/** Kontextmenü auf Karte, Verbindung oder Fläche. */
export function openCanvasMenu(board: CanvasBoard, event: MouseEvent): void {
  if (board.isReadOnly || isTypingTarget(event.target)) return;
  const target = event.target as Element;
  const nodeId = target.closest<HTMLElement>('.canvas-node')?.dataset['nodeId'];
  const edgeId = target.closest<HTMLElement>('[data-edge-id]')?.dataset['edgeId'];
  const id = nodeId ?? edgeId;
  if (id !== undefined && !board.selection.has(id)) board.select([id]);
  const menu = new Menu(board.options.renderer.icons);
  const node = nodeId === undefined ? null : board.node(nodeId);
  const edge = edgeId === undefined ? null : board.edge(edgeId);
  if (node) nodeEntries(menu, board, node);
  else if (edge) edgeEntries(menu, board, edge);
  else paneEntries(menu, board, event);
  menu.showAtMouseEvent(event);
}

function nodeEntries(menu: Menu, board: CanvasBoard, node: CanvasNode): void {
  const single = board.selection.size === 1;
  const labels = {
    text: [t('menu.edit'), 'pencil'],
    file: [t('canvas.openFile'), 'external-link'],
    link: [t('canvas.openInBrowser'), 'external-link'],
    group: [t('canvas.renameGroup'), 'pencil'],
  } as const;
  const [title, icon] = labels[node.type];
  if (single) {
    menu.addItem({ title, icon, onClick: (event) => board.activate(node.id, event) });
  }
  menu
    .addItem({
      title: t('menu.duplicate'),
      icon: 'copy',
      onClick: () => board.duplicateSelection(),
    })
    .addItem({
      title: t('canvas.groupSelection'),
      icon: 'group',
      onClick: () => board.groupSelection(),
    });
  if (node.type !== 'group') {
    menu.addItem({
      title: t('canvas.bringToFront'),
      icon: 'arrow-up',
      onClick: () => board.commit(bringToFront(board.history.document, board.selection)),
    });
  }
  colorEntries(menu, board, node.color);
  removeEntry(menu, board);
}

function edgeEntries(menu: Menu, board: CanvasBoard, edge: CanvasEdge): void {
  menu.addItem({
    title: t('canvas.label'),
    icon: 'type',
    onClick: () => board.editEdgeLabel(edge.id),
  });
  menu.addSeparator();
  const fromArrow = edge.fromEnd === 'arrow';
  const toArrow = edge.toEnd !== 'none';
  const ends = (title: string, from: boolean, to: boolean) =>
    menu.addItem({
      title,
      checked: from === fromArrow && to === toArrow,
      // Standardwerte bleiben aus der Datei weg.
      onClick: () =>
        board.commit(
          updateEdge(board.history.document, edge.id, {
            fromEnd: from ? 'arrow' : undefined,
            toEnd: to ? undefined : 'none',
          }),
        ),
    });
  ends(t('canvas.arrowToTarget'), false, true);
  ends(t('canvas.arrowsBoth'), true, true);
  ends(t('canvas.noArrow'), false, false);
  colorEntries(menu, board, edge.color);
  removeEntry(menu, board);
}

function paneEntries(menu: Menu, board: CanvasBoard, event: MouseEvent): void {
  const at = board.worldPoint(event);
  menu
    .addItem({
      title: t('canvas.newCard'),
      icon: 'sticky-note',
      onClick: () => board.addTextCard(at),
    })
    .addItem({
      title: t('canvas.insertFile'),
      icon: 'file-plus',
      onClick: () => board.addFileCard(at),
    })
    .addItem({ title: t('canvas.insertLink'), icon: 'globe', onClick: () => board.addLinkCard(at) })
    .addItem({ title: t('canvas.newGroup'), icon: 'group', onClick: () => board.addGroup(at) })
    .addSeparator()
    .addItem({ title: t('menu.selectAll'), onClick: () => board.selectAll() })
    .addItem({ title: t('commands.canvasFit'), icon: 'maximize', onClick: () => board.zoomToFit() })
    .addItem({
      title: t('canvas.snap'),
      checked: board.isSnapping,
      onClick: () => board.toggleSnap(),
    });
}

function colorEntries(menu: Menu, board: CanvasBoard, current: string | undefined): void {
  menu.addSeparator();
  for (const [value, name] of [['', t('canvas.noColor')], ...CANVAS_PRESET_COLORS] as const) {
    menu.addItem({
      title: name,
      checked: (current ?? '') === value,
      onClick: () => board.colorSelection(value === '' ? undefined : value),
    });
  }
}

function removeEntry(menu: Menu, board: CanvasBoard): void {
  menu.addSeparator().addItem({
    title: t('common.remove'),
    icon: 'trash',
    warning: true,
    onClick: () => board.removeSelection(),
  });
}
