/**
 * Einstellungen der Graph-Ansicht im Format von `graph.json` (Bauplan 5, P4: Graph). Die Namen der
 * Felder sind die der Datei, damit ein Vault seine Einstellungen mitbringt; was die Kräfte genau
 * bewirken, legt Mycels Layout fest (`forcesFromOptions`).
 */

/** Farbe einer Gruppe wie in `graph.json`: RGB als Zahl (`0xRRGGBB`), Deckkraft 0..1. */
export interface GraphColor {
  readonly rgb: number;
  readonly a: number;
}

/** Notizen, die zur Suchabfrage passen, bekommen die Farbe der ersten passenden Gruppe. */
export interface GraphColorGroup {
  readonly query: string;
  readonly color: GraphColor;
}

export interface GraphOptions {
  /** Suchabfrage, die die Dateien im Graph eingrenzt; leer heißt alle. */
  readonly search: string;
  readonly showTags: boolean;
  readonly showAttachments: boolean;
  /** Links auf noch nicht angelegte Notizen ausblenden. */
  readonly hideUnresolved: boolean;
  /** Knoten ohne Verbindung zeigen. */
  readonly showOrphans: boolean;
  readonly colorGroups: readonly GraphColorGroup[];
  readonly showArrow: boolean;
  /** Ab wann Beschriftungen erscheinen, −3 (früh) bis 3 (spät). */
  readonly textFadeMultiplier: number;
  readonly nodeSizeMultiplier: number;
  readonly lineSizeMultiplier: number;
  /** Zug zur Mitte, 0..1. */
  readonly centerStrength: number;
  /** Abstoßung zwischen Knoten, 0..20. */
  readonly repelStrength: number;
  /** Zug entlang der Links, 0..1. */
  readonly linkStrength: number;
  /** Ziel-Länge eines Links, 30..500. */
  readonly linkDistance: number;
  /** Zuletzt gewählte Vergrößerung. */
  readonly scale: number;
  /** Eingeklappte Abschnitte der Steuerung, Schlüssel wie in `graph.json`. */
  readonly 'collapse-filter': boolean;
  readonly 'collapse-color-groups': boolean;
  readonly 'collapse-display': boolean;
  readonly 'collapse-forces': boolean;
}

/** Zusätzliche Einstellungen des lokalen Graphen; sie stehen im Zustand seines Tabs. */
export interface LocalGraphOptions extends GraphOptions {
  /** Wie viele Schritte vom Mittelpunkt aus, 1..5. */
  readonly localJumps: number;
  readonly localBacklinks: boolean;
  readonly localForelinks: boolean;
  /** Links zwischen den Nachbarn zeigen, nicht nur die zum Mittelpunkt hin. */
  readonly localInterlinks: boolean;
}

export const DEFAULT_GRAPH_OPTIONS: GraphOptions = {
  search: '',
  showTags: false,
  showAttachments: false,
  hideUnresolved: false,
  showOrphans: true,
  colorGroups: [],
  showArrow: false,
  textFadeMultiplier: 0,
  nodeSizeMultiplier: 1,
  lineSizeMultiplier: 1,
  centerStrength: 0.5,
  repelStrength: 10,
  linkStrength: 1,
  linkDistance: 250,
  scale: 1,
  'collapse-filter': false,
  'collapse-color-groups': true,
  'collapse-display': true,
  'collapse-forces': true,
};

export const DEFAULT_LOCAL_GRAPH_OPTIONS: LocalGraphOptions = {
  ...DEFAULT_GRAPH_OPTIONS,
  localJumps: 1,
  localBacklinks: true,
  localForelinks: true,
  localInterlinks: false,
};

/** Wertebereiche der Zahlen; die Steuerung nutzt sie für ihre Regler. */
export const GRAPH_NUMBER_RANGES = {
  textFadeMultiplier: { min: -3, max: 3, step: 0.1 },
  nodeSizeMultiplier: { min: 0.1, max: 5, step: 0.05 },
  lineSizeMultiplier: { min: 0.1, max: 5, step: 0.05 },
  centerStrength: { min: 0, max: 1, step: 0.01 },
  repelStrength: { min: 0, max: 20, step: 0.1 },
  linkStrength: { min: 0, max: 1, step: 0.01 },
  linkDistance: { min: 30, max: 500, step: 1 },
  scale: { min: 0.02, max: 8, step: 0.01 },
  localJumps: { min: 1, max: 5, step: 1 },
} as const satisfies Record<string, { min: number; max: number; step: number }>;

type NumberKey = keyof typeof GRAPH_NUMBER_RANGES;

function readNumber(json: Record<string, unknown>, key: NumberKey, fallback: number): number {
  const value = json[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const { min, max } = GRAPH_NUMBER_RANGES[key];
  return Math.min(max, Math.max(min, value));
}

function readBoolean(json: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = json[key];
  return typeof value === 'boolean' ? value : fallback;
}

function readColor(value: unknown): GraphColor | null {
  if (typeof value !== 'object' || value === null) return null;
  const { rgb, a } = value as { rgb?: unknown; a?: unknown };
  if (typeof rgb !== 'number' || !Number.isInteger(rgb) || rgb < 0 || rgb > 0xffffff) return null;
  const alpha = typeof a === 'number' && Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1;
  return { rgb, a: alpha };
}

function readColorGroups(value: unknown): GraphColorGroup[] {
  if (!Array.isArray(value)) return [];
  const groups: GraphColorGroup[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { query } = entry as { query?: unknown };
    const color = readColor((entry as { color?: unknown }).color);
    if (typeof query === 'string' && color) groups.push({ query, color });
  }
  return groups;
}

/**
 * Liest `graph.json`; fehlende, falsch getypte oder zu große Werte ersetzt die Voreinstellung bzw.
 * die Grenze des Bereichs, damit eine kaputte Datei den Graph nicht unbedienbar macht.
 */
export function graphOptionsFromJson(json: Record<string, unknown>): GraphOptions {
  const d = DEFAULT_GRAPH_OPTIONS;
  return {
    search: typeof json['search'] === 'string' ? json['search'] : d.search,
    showTags: readBoolean(json, 'showTags', d.showTags),
    showAttachments: readBoolean(json, 'showAttachments', d.showAttachments),
    hideUnresolved: readBoolean(json, 'hideUnresolved', d.hideUnresolved),
    showOrphans: readBoolean(json, 'showOrphans', d.showOrphans),
    colorGroups: readColorGroups(json['colorGroups']),
    showArrow: readBoolean(json, 'showArrow', d.showArrow),
    textFadeMultiplier: readNumber(json, 'textFadeMultiplier', d.textFadeMultiplier),
    nodeSizeMultiplier: readNumber(json, 'nodeSizeMultiplier', d.nodeSizeMultiplier),
    lineSizeMultiplier: readNumber(json, 'lineSizeMultiplier', d.lineSizeMultiplier),
    centerStrength: readNumber(json, 'centerStrength', d.centerStrength),
    repelStrength: readNumber(json, 'repelStrength', d.repelStrength),
    linkStrength: readNumber(json, 'linkStrength', d.linkStrength),
    linkDistance: readNumber(json, 'linkDistance', d.linkDistance),
    scale: readNumber(json, 'scale', d.scale),
    'collapse-filter': readBoolean(json, 'collapse-filter', d['collapse-filter']),
    'collapse-color-groups': readBoolean(json, 'collapse-color-groups', d['collapse-color-groups']),
    'collapse-display': readBoolean(json, 'collapse-display', d['collapse-display']),
    'collapse-forces': readBoolean(json, 'collapse-forces', d['collapse-forces']),
  };
}

/** Wie {@link graphOptionsFromJson}, dazu die Felder des lokalen Graphen. */
export function localGraphOptionsFromJson(json: Record<string, unknown>): LocalGraphOptions {
  const d = DEFAULT_LOCAL_GRAPH_OPTIONS;
  return {
    ...graphOptionsFromJson(json),
    localJumps: Math.round(readNumber(json, 'localJumps', d.localJumps)),
    localBacklinks: readBoolean(json, 'localBacklinks', d.localBacklinks),
    localForelinks: readBoolean(json, 'localForelinks', d.localForelinks),
    localInterlinks: readBoolean(json, 'localInterlinks', d.localInterlinks),
  };
}

/** Kräfte des Layouts, wie sie der Worker bekommt. */
export interface GraphForces {
  readonly centerStrength: number;
  readonly repelStrength: number;
  readonly linkStrength: number;
  readonly linkDistance: number;
}

export function forcesFromOptions(options: GraphOptions): GraphForces {
  return {
    centerStrength: options.centerStrength,
    repelStrength: options.repelStrength,
    linkStrength: options.linkStrength,
    linkDistance: options.linkDistance,
  };
}
