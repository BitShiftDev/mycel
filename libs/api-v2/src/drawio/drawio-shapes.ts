import {
  CylinderShape,
  RectangleShape,
  registerDefaultShapes,
  Shape,
  ShapeRegistry,
  SwimlaneShape,
  type AbstractCanvas2D,
} from '@maxgraph/core';

type Paint = (canvas: AbstractCanvas2D, w: number, h: number, shape: Shape) => void;

/** Ein Wert aus dem Stil, den maxGraph nicht kennt, etwa `size` oder `top`. */
function styleValue(shape: Shape, key: string, fallback: number): number {
  const value = (shape.style as Record<string, unknown> | null)?.[key];
  return typeof value === 'number' ? value : fallback;
}

/** `size` ist je nach Form ein Anteil der Breite oder ein fester Wert. */
function inset(shape: Shape, length: number, fallback: number): number {
  const size = styleValue(shape, 'size', fallback);
  return Math.min(length / 2, size <= 1 ? size * length : size);
}

function shapeFrom(paint: Paint) {
  return class extends Shape {
    override paintVertexShape(c: AbstractCanvas2D, x: number, y: number, w: number, h: number) {
      c.translate(x, y);
      paint(c, w, h, this);
    }
  };
}

function polygon(c: AbstractCanvas2D, points: readonly (readonly [number, number])[]): void {
  c.begin();
  points.forEach(([x, y], index) => (index === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
  c.close();
  c.fillAndStroke();
}

function line(c: AbstractCanvas2D, x1: number, y1: number, x2: number, y2: number): void {
  c.begin();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

const umlActor: Paint = (c, w, h) => {
  c.ellipse(w / 4, 0, w / 2, h / 4);
  c.fillAndStroke();
  line(c, w / 2, h / 4, w / 2, (2 * h) / 3);
  line(c, 0, h / 3, w, h / 3);
  line(c, w / 2, (2 * h) / 3, 0, h);
  line(c, w / 2, (2 * h) / 3, w, h);
};

/** Rechteck, dessen Seiten einzeln fehlen können; draw.io baut daraus Tabellenzellen. */
const partialRectangle: Paint = (c, w, h, shape) => {
  c.rect(0, 0, w, h);
  c.fill();
  const sides = [
    ['top', 0, 0, w, 0],
    ['right', w, 0, w, h],
    ['bottom', 0, h, w, h],
    ['left', 0, 0, 0, h],
  ] as const;
  for (const [side, x1, y1, x2, y2] of sides) {
    if (styleValue(shape, side, 1) !== 0) line(c, x1, y1, x2, y2);
  }
};

/** Zeilen einer Tabelle zeichnen nur ihre Fläche. */
const tableRow: Paint = (c, w, h) => {
  c.rect(0, 0, w, h);
  c.fill();
};

const process: Paint = (c, w, h, shape) => {
  const size = inset(shape, w, 0.1);
  c.rect(0, 0, w, h);
  c.fillAndStroke();
  line(c, size, 0, size, h);
  line(c, w - size, 0, w - size, h);
};

const internalStorage: Paint = (c, w, h, shape) => {
  c.rect(0, 0, w, h);
  c.fillAndStroke();
  const dx = Math.min(w, styleValue(shape, 'dx', 20));
  const dy = Math.min(h, styleValue(shape, 'dy', 20));
  line(c, 0, dy, w, dy);
  line(c, dx, 0, dx, h);
};

const parallelogram: Paint = (c, w, h, shape) => {
  const size = inset(shape, w, 0.2);
  polygon(c, [
    [0, h],
    [size, 0],
    [w, 0],
    [w - size, h],
  ]);
};

const trapezoid: Paint = (c, w, h, shape) => {
  const size = inset(shape, w, 0.2);
  polygon(c, [
    [0, h],
    [size, 0],
    [w - size, 0],
    [w, h],
  ]);
};

const step: Paint = (c, w, h, shape) => {
  const size = inset(shape, w, 0.2);
  polygon(c, [
    [0, 0],
    [w - size, 0],
    [w, h / 2],
    [w - size, h],
    [0, h],
    [size, h / 2],
  ]);
};

const card: Paint = (c, w, h, shape) => {
  const size = inset(shape, Math.min(w, h), 30);
  polygon(c, [
    [size, 0],
    [w, 0],
    [w, h],
    [0, h],
    [0, size],
  ]);
};

const note: Paint = (c, w, h, shape) => {
  const size = inset(shape, Math.min(w, h), 30);
  polygon(c, [
    [0, 0],
    [w - size, 0],
    [w, size],
    [w, h],
    [0, h],
  ]);
  line(c, w - size, 0, w - size, size);
  line(c, w - size, size, w, size);
};

const document: Paint = (c, w, h, shape) => {
  const dy = inset(shape, h, 0.3);
  c.begin();
  c.moveTo(0, 0);
  c.lineTo(w, 0);
  c.lineTo(w, h - dy / 2);
  c.quadTo((w * 3) / 4, h - dy * 1.4, w / 2, h - dy / 2);
  c.quadTo(w / 4, h + dy * 0.4, 0, h - dy / 2);
  c.close();
  c.fillAndStroke();
};

/** Datenspeicher mit zwei Ringen unter dem Deckel. */
class DatastoreShape extends CylinderShape {
  override redrawPath(
    c: AbstractCanvas2D,
    x: number,
    y: number,
    w: number,
    h: number,
    isForeground = false,
  ): void {
    const dy = Math.min(h / 2, Math.round(h / 8) + this.strokeWidth - 1);
    if (!isForeground) {
      c.moveTo(0, dy);
      c.curveTo(0, -dy / 3, w, -dy / 3, w, dy);
      c.lineTo(w, h - dy);
      c.curveTo(w, h + dy / 3, 0, h + dy / 3, 0, h - dy);
      c.close();
      return;
    }
    for (const top of [dy, dy * 1.5, dy * 2]) {
      c.moveTo(0, top);
      c.curveTo(0, top + (4 / 3) * dy, w, top + (4 / 3) * dy, w, top);
    }
  }
}

const SHAPES = {
  umlActor: shapeFrom(umlActor),
  partialRectangle: shapeFrom(partialRectangle),
  tableRow: shapeFrom(tableRow),
  table: SwimlaneShape,
  process: shapeFrom(process),
  internalStorage: shapeFrom(internalStorage),
  parallelogram: shapeFrom(parallelogram),
  trapezoid: shapeFrom(trapezoid),
  step: shapeFrom(step),
  card: shapeFrom(card),
  note: shapeFrom(note),
  document: shapeFrom(document),
  datastore: DatastoreShape,
  cylinder3: CylinderShape,
  rectangle: RectangleShape,
};

/** Meldet die Formen an, die draw.io zusätzlich zu maxGraph mitbringt. */
export function registerDrawioShapes(): void {
  registerDefaultShapes();
  for (const [name, shape] of Object.entries(SHAPES)) ShapeRegistry.add(name, shape);
}
