import { bringToFront, updateEdge, type CanvasEdge, type CanvasNode } from '@mycel/core/canvas';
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
    text: ['Bearbeiten', 'pencil'],
    file: ['Datei öffnen', 'external-link'],
    link: ['Im Browser öffnen', 'external-link'],
    group: ['Gruppe benennen', 'pencil'],
  } as const;
  const [title, icon] = labels[node.type];
  if (single) {
    menu.addItem({ title, icon, onClick: (event) => board.activate(node.id, event) });
  }
  menu
    .addItem({ title: 'Duplizieren', icon: 'copy', onClick: () => board.duplicateSelection() })
    .addItem({ title: 'Gruppieren', icon: 'group', onClick: () => board.groupSelection() });
  if (node.type !== 'group') {
    menu.addItem({
      title: 'Nach vorne holen',
      icon: 'arrow-up',
      onClick: () => board.commit(bringToFront(board.history.document, board.selection)),
    });
  }
  colorEntries(menu, board, node.color);
  removeEntry(menu, board);
}

function edgeEntries(menu: Menu, board: CanvasBoard, edge: CanvasEdge): void {
  menu.addItem({
    title: 'Beschriften',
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
  ends('Pfeil zum Ziel', false, true);
  ends('Pfeile an beiden Enden', true, true);
  ends('Ohne Pfeil', false, false);
  colorEntries(menu, board, edge.color);
  removeEntry(menu, board);
}

function paneEntries(menu: Menu, board: CanvasBoard, event: MouseEvent): void {
  const at = board.worldPoint(event);
  menu
    .addItem({ title: 'Neue Karte', icon: 'sticky-note', onClick: () => board.addTextCard(at) })
    .addItem({ title: 'Datei einfügen', icon: 'file-plus', onClick: () => board.addFileCard(at) })
    .addItem({ title: 'Weblink einfügen', icon: 'globe', onClick: () => board.addLinkCard(at) })
    .addItem({ title: 'Neue Gruppe', icon: 'group', onClick: () => board.addGroup(at) })
    .addSeparator()
    .addItem({ title: 'Alles auswählen', onClick: () => board.selectAll() })
    .addItem({ title: 'Alles einpassen', icon: 'maximize', onClick: () => board.zoomToFit() })
    .addItem({
      title: 'Am Raster ausrichten',
      checked: board.isSnapping,
      onClick: () => board.toggleSnap(),
    });
}

function colorEntries(menu: Menu, board: CanvasBoard, current: string | undefined): void {
  menu.addSeparator();
  for (const [value, name] of [['', 'Ohne Farbe'], ...CANVAS_PRESET_COLORS] as const) {
    menu.addItem({
      title: name,
      checked: (current ?? '') === value,
      onClick: () => board.colorSelection(value === '' ? undefined : value),
    });
  }
}

function removeEntry(menu: Menu, board: CanvasBoard): void {
  menu.addSeparator().addItem({
    title: 'Entfernen',
    icon: 'trash',
    warning: true,
    onClick: () => board.removeSelection(),
  });
}
