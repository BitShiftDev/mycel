/**
 * @mycel/core/canvas: Dateiformat, Bearbeitung und Geometrie der Canvas-Ansicht (Bauplan 5, P4).
 *
 * Wie `@mycel/core/bases` ein eigener Einstieg, damit das Startbundle der App nicht wächst:
 * Importiert wird er nur von Modulen, die erst mit dem ersten Canvas geladen werden.
 */
export {
  CanvasFormatError,
  EMPTY_CANVAS,
  parseCanvas,
  serializeCanvas,
  type CanvasBackgroundStyle,
  type CanvasColorValue,
  type CanvasDocument,
  type CanvasEdge,
  type CanvasEnd,
  type CanvasFileNode,
  type CanvasGroupNode,
  type CanvasLinkNode,
  type CanvasNode,
  type CanvasSide,
  type CanvasTextNode,
} from './canvas-data';
export {
  addNode,
  bringToFront,
  connectNodes,
  createCanvasId,
  extractFragment,
  GROUP_PADDING,
  groupNodes,
  insertFragment,
  moveNodes,
  removeElements,
  renameCanvasFiles,
  setColor,
  updateEdge,
  updateNode,
  withGroupMembers,
  type CanvasFragment,
} from './canvas-edit';
export {
  anchorPoint,
  boundingBox,
  CANVAS_SIDES,
  centerOf,
  containsPoint,
  containsRect,
  curveBetween,
  curvePath,
  edgeCurve,
  intersects,
  nearestSide,
  OPPOSITE_SIDE,
  pointOnCurve,
  rectFromPoints,
  snapTo,
  type CanvasPoint,
  type CanvasRect,
  type EdgeCurve,
} from './canvas-geometry';
export { CanvasHistory } from './canvas-history';
export { mergeCanvas, type CanvasMergeResult } from './canvas-merge';
