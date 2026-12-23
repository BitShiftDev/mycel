import { t } from '@mycel/i18n';
import {
  DEFAULT_DOCK_SIZE,
  LayoutDock,
  LayoutLeaf,
  LayoutSplit,
  LayoutTabs,
  LayoutWindow,
  type SplitDirection,
  type ViewState,
  type WindowBounds,
} from './layout-nodes';

export interface LeafJson {
  readonly id: string;
  readonly type: 'leaf';
  readonly view: ViewState;
  /** Kennung des Pfads; fehlt bei Tabs außerhalb eines Pfads. */
  readonly trail?: string;
}

export interface TabsJson {
  readonly id: string;
  readonly type: 'tabs';
  readonly current: number;
  /** Anteil am Platz der Teilung; fehlt, wenn er 1 ist. */
  readonly size?: number;
  readonly children: readonly LeafJson[];
}

export interface SplitJson {
  readonly id: string;
  readonly type: 'split';
  readonly direction: SplitDirection;
  /** Anteil am Platz der übergeordneten Teilung; fehlt, wenn er 1 ist. */
  readonly size?: number;
  readonly children: readonly (SplitJson | TabsJson)[];
}

/** Ein eigenes Fenster: Wurzel mit Lage und Größe auf dem Bildschirm. */
export interface WindowJson extends WindowBounds {
  readonly id: string;
  readonly type: 'window';
  readonly direction: SplitDirection;
  readonly children: readonly (SplitJson | TabsJson)[];
}

export interface DockJson {
  readonly id: string;
  readonly type: 'dock';
  readonly collapsed: boolean;
  readonly size: number;
  readonly children: readonly (SplitJson | TabsJson)[];
}

/** Gespeichertes Layout in `.mycel/workspace.json`; eigenes Format, nicht Obsidians. */
export interface LayoutJson {
  readonly version: 1;
  readonly main: SplitJson;
  readonly left: DockJson;
  readonly right: DockJson;
  /** Eigene Fenster; fehlt in Dateien älterer Versionen. */
  readonly floating?: readonly WindowJson[];
  readonly active: string | null;
}

/** Das gespeicherte Layout ist unbrauchbar; die App beginnt dann mit einem neuen. */
export class LayoutParseError extends Error {
  constructor(message: string) {
    super(t('internalErrors.layoutInvalid', { reason: message }));
    this.name = 'LayoutParseError';
  }
}

export interface ParsedLayout {
  readonly main: LayoutSplit;
  readonly left: LayoutDock;
  readonly right: LayoutDock;
  readonly floating: readonly LayoutWindow[];
  readonly active: LayoutLeaf | null;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Baut den Layout-Baum aus JSON. Die Datei liegt im Vault und kann von Hand oder von einer
 * anderen Version bearbeitet worden sein; deshalb wird jeder Knoten geprüft, statt dem Inhalt zu
 * vertrauen. Leere Tab-Gruppen fallen weg.
 */
export function parseLayout(json: unknown): ParsedLayout {
  if (!isObject(json)) throw new LayoutParseError(t('internalErrors.layoutNoObject'));
  if (json['version'] !== 1)
    throw new LayoutParseError(
      t('internalErrors.layoutVersion', { version: String(json['version']) }),
    );

  const ids = new Set<string>();
  const leaves = new Map<string, LayoutLeaf>();

  const id = (node: Json): string => {
    const value = node['id'];
    if (typeof value !== 'string' || value === '')
      throw new LayoutParseError(t('internalErrors.layoutIdMissing'));
    if (ids.has(value))
      throw new LayoutParseError(t('internalErrors.layoutIdTwice', { id: value }));
    ids.add(value);
    return value;
  };

  const children = (node: Json): unknown[] => {
    const value = node['children'];
    if (!Array.isArray(value))
      throw new LayoutParseError(t('internalErrors.layoutChildrenMissing'));
    return value;
  };

  const viewState = (value: unknown): ViewState => {
    if (!isObject(value) || typeof value['type'] !== 'string') {
      throw new LayoutParseError(t('internalErrors.layoutViewWithoutType'));
    }
    const state = value['state'];
    return {
      type: value['type'],
      ...(isObject(state) ? { state } : {}),
      ...(value['pinned'] === true ? { pinned: true } : {}),
    };
  };

  const tabs = (node: Json, parent: LayoutSplit): LayoutTabs | null => {
    const result = new LayoutTabs(id(node), parent);
    result.size = positive(node['size']) ?? 1;
    for (const child of children(node)) {
      if (!isObject(child) || child['type'] !== 'leaf')
        throw new LayoutParseError(t('internalErrors.layoutTabExpected'));
      const leaf = new LayoutLeaf(id(child), result, viewState(child['view']));
      const trail = child['trail'];
      if (typeof trail === 'string' && trail !== '') leaf.trail = trail;
      result.children.push(leaf);
      leaves.set(leaf.id, leaf);
    }
    const current = node['current'];
    result.current =
      typeof current === 'number' && Number.isInteger(current)
        ? Math.max(0, Math.min(current, result.children.length - 1))
        : 0;
    return result.children.length > 0 ? result : null;
  };

  const fill = (target: LayoutSplit, node: Json): void => {
    for (const child of children(node)) {
      if (!isObject(child)) throw new LayoutParseError(t('internalErrors.layoutNodeExpected'));
      let parsed: LayoutSplit | LayoutTabs | null;
      if (child['type'] === 'tabs') {
        parsed = tabs(child, target);
      } else if (child['type'] === 'split') {
        parsed = split(child, target);
      } else {
        throw new LayoutParseError(
          t('internalErrors.layoutUnknownNode', { type: String(child['type']) }),
        );
      }
      if (parsed) target.children.push(parsed);
    }
  };

  const direction = (value: unknown): SplitDirection => {
    if (value !== 'vertical' && value !== 'horizontal') {
      throw new LayoutParseError(t('internalErrors.layoutDirection', { direction: String(value) }));
    }
    return value;
  };

  const split = (node: Json, parent: LayoutSplit | null): LayoutSplit | null => {
    const result = new LayoutSplit(id(node), parent, direction(node['direction']));
    result.size = positive(node['size']) ?? 1;
    fill(result, node);
    return result.children.length > 0 || !parent ? result : null;
  };

  const dock = (value: unknown, side: 'left' | 'right'): LayoutDock => {
    if (!isObject(value) || value['type'] !== 'dock')
      throw new LayoutParseError(t('internalErrors.layoutSide', { side }));
    const size = value['size'];
    const result = new LayoutDock(
      id(value),
      side,
      value['collapsed'] === true,
      typeof size === 'number' && Number.isFinite(size) ? size : DEFAULT_DOCK_SIZE,
    );
    fill(result, value);
    return result;
  };

  const mainJson = json['main'];
  if (!isObject(mainJson) || mainJson['type'] !== 'split') {
    throw new LayoutParseError(t('internalErrors.layoutMainMissing'));
  }
  const main = split(mainJson, null) as LayoutSplit;
  const left = dock(json['left'], 'left');
  const right = dock(json['right'], 'right');
  // Fenster sind entbehrlich: Ein unbrauchbares fällt weg, statt das ganze Layout zu verwerfen.
  const floating: LayoutWindow[] = [];
  const windows = json['floating'];
  for (const value of Array.isArray(windows) ? windows : []) {
    if (!isObject(value) || value['type'] !== 'window') continue;
    const width = positive(value['width']);
    const height = positive(value['height']);
    const x = finite(value['x']);
    const y = finite(value['y']);
    if (width === null || height === null) continue;
    const window = new LayoutWindow(id(value), {
      ...(x !== null && y !== null ? { x, y } : {}),
      width,
      height,
    });
    window.direction = direction(value['direction'] ?? 'vertical');
    fill(window, value);
    if (window.children.length > 0) floating.push(window);
  }

  const activeId = json['active'];
  const active = typeof activeId === 'string' ? (leaves.get(activeId) ?? null) : null;
  return { main, left, right, floating, active };
}
