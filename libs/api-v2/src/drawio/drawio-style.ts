import type { DrawioCell } from './drawio-file';

/** Werte, die maxGraph als Wahrheitswert erwartet; draw.io schreibt `0` und `1`. */
const FLAGS: ReadonlySet<string> = new Set([
  'absoluteArcSize',
  'anchorPointDirection',
  'backgroundOutline',
  'curved',
  'dashed',
  'endFill',
  'entryPerimeter',
  'exitPerimeter',
  'fixDash',
  'flipH',
  'flipV',
  'glass',
  'horizontal',
  'imageAspect',
  'noEdgeStyle',
  'noLabel',
  'orthogonal',
  'orthogonalLoop',
  'portConstraintRotation',
  'rounded',
  'shadow',
  'startFill',
  'swimlaneLine',
]);

/** Die Seite unter dem Diagramm. */
export const PAGE_COLOR = '#ffffff';

/** Aussehen ohne eigene Angaben: draw.io zeichnet schwarz auf weiß, maxGraph blau. */
export const DEFAULT_TEXT = {
  fontColor: '#000000',
  fontSize: 12,
  fontFamily: 'Helvetica, Arial, sans-serif',
};
export const DEFAULT_VERTEX = { ...DEFAULT_TEXT, fillColor: '#ffffff', strokeColor: '#000000' };
export const DEFAULT_EDGE = {
  ...DEFAULT_TEXT,
  strokeColor: '#000000',
  labelBackgroundColor: '#ffffff',
};

/** Was `default` je Farbe heißt. Diagramme stehen wie PDFs immer auf einer weißen Seite. */
const DEFAULT_COLORS: Readonly<Record<string, string>> = {
  fillColor: '#ffffff',
  swimlaneFillColor: '#ffffff',
  labelBackgroundColor: '#ffffff',
  gradientColor: '#ffffff',
  strokeColor: '#000000',
  fontColor: '#000000',
  labelBorderColor: '#000000',
};

/** Namen ohne Wert, mit denen draw.io Stile abkürzt. */
const NAMED_STYLES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  text: { fillColor: 'none', strokeColor: 'none', align: 'left', verticalAlign: 'top' },
  edgeLabel: {
    fillColor: 'none',
    strokeColor: 'none',
    labelBackgroundColor: 'default',
    fontSize: '11',
  },
  group: { fillColor: 'none', strokeColor: 'none', verticalAlign: 'top' },
  swimlane: { shape: 'swimlane', fontStyle: '1', startSize: '23', verticalAlign: 'top' },
  ellipse: { shape: 'ellipse' },
  rhombus: { shape: 'rhombus' },
  triangle: { shape: 'triangle' },
  hexagon: { shape: 'hexagon' },
  line: { shape: 'line', strokeWidth: '4' },
  image: { shape: 'image', verticalAlign: 'top', verticalLabelPosition: 'bottom' },
};

const SHAPE_ALIASES: Readonly<Record<string, string>> = {
  flexArrow: 'arrowConnector',
  cylinder2: 'cylinder3',
  ext: 'rectangle',
  rect: 'rectangle',
  text: 'rectangle',
  'mxgraph.basic.rect': 'rectangle',
  'mxgraph.flowchart.decision': 'rhombus',
  'mxgraph.flowchart.process': 'rectangle',
  'mxgraph.flowchart.start_1': 'ellipse',
  'mxgraph.flowchart.start_2': 'ellipse',
  'mxgraph.flowchart.on-page_reference': 'ellipse',
  'mxgraph.flowchart.database': 'cylinder3',
  'mxgraph.flowchart.document': 'document',
  'mxgraph.flowchart.data': 'parallelogram',
  'mxgraph.flowchart.predefined_process': 'process',
};

const PERIMETERS: Readonly<Record<string, string>> = {
  ellipse: 'ellipsePerimeter',
  doubleEllipse: 'ellipsePerimeter',
  rhombus: 'rhombusPerimeter',
  triangle: 'trianglePerimeter',
  hexagon: 'hexagonPerimeter2',
};

const EDGE_STYLES: ReadonlySet<string> = new Set([
  'orthogonalEdgeStyle',
  'elbowEdgeStyle',
  'entityRelationEdgeStyle',
  'segmentEdgeStyle',
  'isometricEdgeStyle',
]);

/** Weder Markup noch Adressen: Werte landen in Attributen und CSS. */
const SAFE_VALUE = /^(?!.*(?:url\s*\(|script:))[^<>"\\]*$/i;
/** Bilder nur aus der Datei selbst; ein Diagramm soll beim Ansehen nichts aus dem Netz holen. */
const EMBEDDED_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml),/i;

function colorOf(key: string, value: string): string {
  // `light-dark(hell, dunkel)`: Die Seite ist hell.
  const light = /^light-dark\(\s*((?:[^(),]|\([^()]*\))+?)\s*,/.exec(value)?.[1] ?? value;
  return light === 'default' ? (DEFAULT_COLORS[key] ?? 'none') : light;
}

export interface MappedStyle {
  readonly style: Record<string, string | number | boolean>;
  /** Eine Form, die Mycel nicht kennt; an ihrer Stelle steht ein Rechteck. */
  readonly unknownShape: string | null;
}

/** Übersetzt den Stil von draw.io in den von maxGraph. */
export function mapStyle(cell: DrawioCell, isKnownShape: (name: string) => boolean): MappedStyle {
  const isEdge = cell.kind === 'edge';
  const raw = new Map(Object.entries(isEdge ? { endArrow: 'classic' } : {}));
  let unknownShape: string | null = null;
  for (const name of cell.styleNames) {
    const named = NAMED_STYLES[name];
    if (named) for (const [key, value] of Object.entries(named)) raw.set(key, value);
    else if (isKnownShape(name)) raw.set('shape', name);
  }
  for (const [key, value] of cell.style) raw.set(key, value);

  const style: MappedStyle['style'] = {};
  for (const [key, value] of raw) {
    if (key === 'image') {
      // Das Semikolon vor `base64` trennte im Stil zwei Werte, draw.io lässt es deshalb weg.
      if (EMBEDDED_IMAGE.test(value)) style[key] = value.replace(',', ';base64,');
      continue;
    }
    if (!SAFE_VALUE.test(value)) continue;
    if (FLAGS.has(key)) style[key] = value === '1';
    else if (/Color$/.test(key)) style[key] = colorOf(key, value);
    else if (/^-?\d+(?:\.\d+)?$/.test(value)) style[key] = Number(value);
    else style[key] = value;
  }

  const wanted = raw.get('shape');
  delete style['shape'];
  if (wanted !== undefined && !(isEdge && wanted === 'connector')) {
    const shape = SHAPE_ALIASES[wanted] ?? wanted;
    if (isKnownShape(shape)) style['shape'] = shape;
    else unknownShape = wanted;
  }
  const perimeter = PERIMETERS[String(style['shape'])];
  delete style['perimeter'];
  if (perimeter && !isEdge) style['perimeter'] = perimeter;

  const edgeStyle = raw.get('edgeStyle');
  delete style['edgeStyle'];
  if (isEdge && edgeStyle !== undefined) {
    if (EDGE_STYLES.has(edgeStyle)) style['edgeStyle'] = edgeStyle;
    else style['noEdgeStyle'] = true;
  }
  return { style, unknownShape };
}
