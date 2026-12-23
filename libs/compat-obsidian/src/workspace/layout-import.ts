import { t } from '@mycel/i18n';
import type { LayoutJson } from '@mycel/api-v2';

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function idOf(node: Json): string {
  const { id } = node;
  return typeof id === 'string' && id ? id : `knoten-${Math.random().toString(36).slice(2, 12)}`;
}

function childrenOf(node: Json): Json[] {
  return Array.isArray(node['children']) ? node['children'].filter(isObject) : [];
}

function sizeOf(node: Json): Json {
  return typeof node['size'] === 'number' ? { size: node['size'] } : {};
}

/** Mycel schreibt den Zustand eines Tabs unter `view`, Plugins unter `state`. */
function leafFrom(node: Json): Json {
  const source = isObject(node['view']) ? node['view'] : node['state'];
  const view = isObject(source) ? source : {};
  return {
    id: idOf(node),
    type: 'leaf',
    view: {
      type: typeof view['type'] === 'string' ? view['type'] : 'empty',
      ...(isObject(view['state']) ? { state: view['state'] } : {}),
      ...(node['pinned'] === true || view['pinned'] === true ? { pinned: true } : {}),
    },
  };
}

function tabsFrom(node: Json): Json {
  return {
    id: idOf(node),
    type: 'tabs',
    current: node['current'] ?? node['currentTab'] ?? 0,
    ...sizeOf(node),
    children: childrenOf(node)
      .filter((child) => child['type'] === 'leaf')
      .map(leafFrom),
  };
}

/** Kinder einer Teilung; ein einzelner Tab ohne Tab-Gruppe bekommt eine eigene. */
function partsFrom(node: Json): Json[] {
  return childrenOf(node).map((child) => {
    if (child['type'] === 'tabs') return tabsFrom(child);
    if (child['type'] === 'leaf') return tabsFrom({ children: [child] });
    return splitFrom(child);
  });
}

function splitFrom(node: Json): Json {
  return {
    id: idOf(node),
    type: 'split',
    direction: node['direction'] === 'horizontal' ? 'horizontal' : 'vertical',
    ...sizeOf(node),
    children: partsFrom(node),
  };
}

function dockFrom(node: unknown, current: LayoutJson['left']): unknown {
  if (!isObject(node)) return current;
  return {
    id: idOf(node),
    type: 'dock',
    collapsed: node['collapsed'] ?? current.collapsed,
    size: node['type'] === 'dock' ? node['size'] : (node['width'] ?? current.size),
    children: partsFrom(node),
  };
}

function windowsFrom(node: unknown): Json[] {
  const windows = Array.isArray(node)
    ? node.filter(isObject)
    : isObject(node)
      ? childrenOf(node)
      : [];
  return windows.map((window) => ({ ...splitFrom(window), ...boundsOf(window), type: 'window' }));
}

function boundsOf(window: Json): Json {
  return Object.fromEntries(
    ['x', 'y', 'width', 'height'].flatMap((key) =>
      typeof window[key] === 'number' ? [[key, window[key]]] : [],
    ),
  );
}

/**
 * Bringt ein Layout aus einem Plugin in Mycels Form, für `workspace.changeLayout`. Plugins nehmen
 * meist das Ergebnis von `getLayout()` und setzen Teile davon in der Form ein, die `ViewState`
 * nahelegt (Homepage: `{ type: 'leaf', state: { type: 'empty' } }` in `main`). Beide Formen dürfen
 * gemischt vorkommen; fehlende Seitenleisten bleiben, wie sie sind.
 */
export function layoutFromPlugin(layout: unknown, current: LayoutJson): unknown {
  if (!isObject(layout) || !isObject(layout['main'])) {
    throw new Error(t('pluginErrors.layoutUnusable'));
  }
  return {
    version: 1,
    main: splitFrom(layout['main']),
    left: dockFrom(layout['left'], current.left),
    right: dockFrom(layout['right'], current.right),
    floating: windowsFrom(layout['floating']),
    active: typeof layout['active'] === 'string' ? layout['active'] : null,
  };
}
