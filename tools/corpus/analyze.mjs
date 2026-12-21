// Zählt, welche Teile der Plugin-API ein gebündeltes Plugin (`main.js`) nutzt (Bauplan 10,
// Schritt 1). Arbeitet nur auf dem Syntaxbaum: Der Code wird nie ausgeführt. Minifizierung
// benennt lokale Variablen um, Eigenschaftsnamen aber nicht; darauf beruht die Zählung.
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';
import { builtinModules } from 'node:module';
import { allMembers, subtypesOf } from './api-index.mjs';

/** @typedef {import('./api-index.mjs').ApiIndex} ApiIndex */

/**
 * @typedef {object} PluginUsage
 * @property {Map<string, number>} exports `require('obsidian').X`, nur bekannte Laufzeitwerte
 * @property {Map<string, number>} unknownExports Namen am Modul `obsidian`, die die Typen nicht
 *   kennen: Kandidaten für Stufe 3 (Bauplan 6.2) oder Rauschen durch wiederverwendete Namen
 * @property {Map<string, number>} members `Vault.read`: Eigenschaft eines erkannten API-Typs
 * @property {Map<string, number>} internals `App.plugins`: am erkannten Typ nicht deklariert
 * @property {Map<string, number>} globals globale Helfer und Erweiterungen (Bauplan 6.3)
 * @property {Map<string, number>} modules andere `require`-Ziele: `electron`, Node, CodeMirror …
 * @property {Map<string, number>} nodeApi Zugriffe auf Node und Electron: `fs.readFileSync`,
 *   `electron.shell.openExternal`, `process.platform`. Zeigt, welche Teile der Shim-Schicht
 *   (Plan „Umstieg auf Tauri 2“, 3.2) gebraucht werden und ob synchron
 * @property {Map<string, number>} nodeGlobals globale Node-Namen ohne `require`: `Buffer`,
 *   `process`, `global`
 * @property {Map<string, number>} risks Hinweise für die Berechtigungsliste (Bauplan 6.4)
 * @property {Map<string, number>} icons Icon-Namen als Literal an `setIcon`, `addRibbonIcon` oder
 *   `icon:`; bestimmen, welche Icons zuerst gezeichnet werden (Bauplan 8.1)
 */

/**
 * Globale Namen, die Node im Fenster mitbringt und die ein Plugin ohne `require` nutzen kann.
 * Unter Tauri muss die Shim-Schicht sie setzen.
 */
const NODE_GLOBALS = new Set([
  'Buffer',
  'process',
  'global',
  '__dirname',
  '__filename',
  'setImmediate',
  'clearImmediate',
]);

const RISKY_MODULES = new Set(['child_process', 'fs', 'fs/promises', 'net', 'http', 'https']);
const NODE_BUILTINS = new Set(builtinModules);

/** @param {Map<string, number>} map @param {string} key */
function bump(map, key) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

/**
 * Name einer nicht berechneten Eigenschaft: `a.b` oder `a["b"]`.
 * @param {any} node MemberExpression
 * @returns {string | undefined}
 */
function propertyName(node) {
  if (!node.computed && node.property.type === 'Identifier') return node.property.name;
  if (node.computed && node.property.type === 'Literal' && typeof node.property.value === 'string')
    return node.property.value;
  return undefined;
}

/**
 * Modulname bei `require("x")`, sonst `undefined`.
 * @param {any} node
 */
function requiredModule(node) {
  if (
    node?.type === 'CallExpression' &&
    node.callee.type === 'Identifier' &&
    node.callee.name === 'require' &&
    node.arguments.length === 1 &&
    node.arguments[0].type === 'Literal' &&
    typeof node.arguments[0].value === 'string'
  ) {
    return node.arguments[0].value;
  }
  return undefined;
}

/**
 * `require("obsidian")`, auch eingewickelt wie bei esbuild: `__toESM(require("obsidian"))`.
 * @param {any} node
 */
function isObsidianRequire(node) {
  if (requiredModule(node) === 'obsidian') return true;
  return node?.type === 'CallExpression' && node.arguments.some(isObsidianRequire);
}

/** @param {string} id */
function moduleCategory(id) {
  if (id === 'electron') return 'electron';
  if (id.startsWith('@codemirror/') || id.startsWith('@lezer/')) return id;
  const base = id.replace(/^node:/, '');
  if (NODE_BUILTINS.has(base)) return `node:${base}`;
  return id;
}

/**
 * Wie {@link requiredModule}, aber auch eingewickelt wie bei esbuild: `__toESM(require("fs"), 1)`.
 * @param {any} node
 * @returns {string | undefined}
 */
function wrappedRequire(node) {
  const direct = requiredModule(node);
  if (direct !== undefined) return direct;
  if (node?.type !== 'CallExpression') return undefined;
  for (const argument of node.arguments) {
    const inner = wrappedRequire(argument);
    if (inner !== undefined) return inner;
  }
  return undefined;
}

/**
 * Pfad, auf den ein Ausdruck in Node oder Electron zeigt: `require("fs")` → `fs`, `fs.promises` →
 * `fs.promises`, `(0, import_fs.readFileSync)` → `fs.readFileSync`. `bindings` ordnet Bezeichner
 * ihren Pfaden zu. `default` fällt weg, weil der Bundler Module damit einwickelt.
 * Minifizierte Bezeichner werden je Datei wiederverwendet; die Zuordnung ist deshalb ein Hinweis.
 * @param {any} node
 * @param {ReadonlyMap<string, string>} bindings
 * @returns {string | undefined}
 */
function nodePath(node, bindings) {
  if (!node) return undefined;
  switch (node.type) {
    case 'Identifier':
      return bindings.get(node.name);
    case 'SequenceExpression':
      return nodePath(node.expressions.at(-1), bindings);
    case 'CallExpression': {
      const id = wrappedRequire(node);
      return id === undefined || id === 'obsidian' ? undefined : moduleCategory(id);
    }
    case 'MemberExpression': {
      const parent = nodePath(node.object, bindings);
      const name = propertyName(node);
      if (parent === undefined || name === undefined) return undefined;
      return name === 'default' ? parent : `${parent}.${name}`;
    }
    default:
      return undefined;
  }
}

/** Unterobjekte von Node-Modulen, unter denen weitere Namen liegen. */
const NODE_NAMESPACES = new Set([
  'promises',
  'constants',
  'posix',
  'win32',
  'stdin',
  'stdout',
  'stderr',
  'env',
  'versions',
  'release',
]);

/** Exporte von `electron`, die ein Plugin im Renderer erreichen kann. */
const ELECTRON_EXPORTS = new Set([
  'app',
  'BrowserWindow',
  'clipboard',
  'contextBridge',
  'dialog',
  'ipcRenderer',
  'Menu',
  'MenuItem',
  'nativeImage',
  'nativeTheme',
  'net',
  'Notification',
  'remote',
  'safeStorage',
  'screen',
  'session',
  'shell',
  'systemPreferences',
  'webContents',
  'webFrame',
  'webUtils',
]);

/**
 * Ob der Pfad wirklich in Node oder Electron liegt. Gebündelte Pakete wie `lodash.debounce` gehören
 * nicht dazu, auch wenn ein Plugin sie über `require` bindet. Minifizierte Bezeichner werden
 * wiederverwendet; wer `e` einmal an `electron` bindet, liest an anderer Stelle `e.state.selection`.
 * Solche Ketten fallen heraus: Electron-Namen müssen bekannt sein, die Tiefe ist begrenzt.
 * @param {string} path
 */
function isNodeApiPath(path) {
  const segments = path.split('.');
  const root = segments[0] ?? '';
  if (root === 'electron' || root === '@electron/remote') {
    const offset = root === 'electron' ? 1 : 0;
    const first = segments[offset];
    if (root === 'electron' && !(first && ELECTRON_EXPORTS.has(first))) return false;
    return segments.length <= 4 + offset - 1;
  }
  if (root.startsWith('node:') || root === 'process' || root === 'Buffer') {
    // Dritte Stufe nur unter den Namensräumen, die Node wirklich hat (`fs.promises.readFile`).
    return (
      segments.length <= 2 || (segments.length === 3 && NODE_NAMESPACES.has(segments[1] ?? ''))
    );
  }
  return false;
}

/**
 * Schlüssel im Bericht: `node:fs` und `fs` sind dasselbe Modul, und `process.env.HOME` zählt bis
 * `process.env`, nicht bis zum gelesenen Wert.
 * @param {string} path
 */
function normalizeApiPath(path) {
  return path.replace(/^node:/, '').replace(/^(process\.(?:env|versions))\..*/, '$1');
}

/**
 * Alle Namen, die irgendwo im Code deklariert werden: Variablen, Funktionen, Klassen, Parameter.
 * Scope-blind, wie der Rest der Analyse.
 * @param {any} ast
 * @returns {Set<string>}
 */
function declaredNames(ast) {
  /** @type {Set<string>} */
  const names = new Set();
  /** @param {any} pattern */
  const addPattern = (pattern) => {
    switch (pattern?.type) {
      case 'Identifier':
        names.add(pattern.name);
        break;
      case 'ObjectPattern':
        for (const property of pattern.properties)
          addPattern(property.type === 'Property' ? property.value : property);
        break;
      case 'ArrayPattern':
        pattern.elements.forEach(addPattern);
        break;
      case 'AssignmentPattern':
        addPattern(pattern.left);
        break;
      case 'RestElement':
        addPattern(pattern.argument);
        break;
    }
  };
  walk.full(ast, (/** @type {any} */ node) => {
    if (node.type === 'VariableDeclarator') addPattern(node.id);
    if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration')
      addPattern(node.id);
    if (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression'
    ) {
      node.params.forEach(addPattern);
    }
  });
  return names;
}

/** @param {string} source */
function parse(source) {
  /** @type {acorn.Options} */
  const options = {
    ecmaVersion: 'latest',
    allowHashBang: true,
    allowReturnOutsideFunction: true,
    allowAwaitOutsideFunction: true,
    allowImportExportEverywhere: true,
  };
  try {
    return acorn.parse(source, { ...options, sourceType: 'script' });
  } catch {
    return acorn.parse(source, { ...options, sourceType: 'module' });
  }
}

/**
 * Eigenschaften je Typ samt geerbten und denen der Untertypen, gecacht pro Index.
 * @type {WeakMap<ApiIndex, Map<string, Set<string>>>}
 */
const memberCache = new WeakMap();

/** @param {ApiIndex} index @param {string} type */
function knownMembers(index, type) {
  let cache = memberCache.get(index);
  if (!cache) memberCache.set(index, (cache = new Map()));
  let members = cache.get(type);
  if (!members) {
    members = allMembers(index, type);
    for (const subtype of subtypesOf(index, type)) {
      for (const name of allMembers(index, subtype)) members.add(name);
    }
    cache.set(type, members);
  }
  return members;
}

/** @type {WeakMap<ApiIndex, Set<string>>} */
const propertyNameCache = new WeakMap();

/**
 * Ob `name` als Eigenschaft eines nativen Objekts, eines API-Typs oder als Erweiterung bekannt ist.
 * @param {ApiIndex} index @param {string} name
 */
function isKnownPropertyName(index, name) {
  let names = propertyNameCache.get(index);
  if (!names) {
    // `__esModule` und `default` fragt der Bundler ab, nicht das Plugin.
    names = new Set([...index.nativeNames, ...index.globalMembers.keys(), '__esModule', 'default']);
    for (const members of index.members.values()) for (const member of members) names.add(member);
    propertyNameCache.set(index, names);
  }
  return names.has(name);
}

/**
 * Analysiert den Quelltext eines Plugins.
 * @param {string} source Inhalt von `main.js`
 * @param {ApiIndex} index aus `buildApiIndex`
 * @returns {PluginUsage}
 */
export function analyzePlugin(source, index) {
  const ast = parse(source);
  /** @type {PluginUsage} */
  const usage = {
    exports: new Map(),
    unknownExports: new Map(),
    members: new Map(),
    internals: new Map(),
    globals: new Map(),
    modules: new Map(),
    nodeApi: new Map(),
    nodeGlobals: new Map(),
    risks: new Map(),
    icons: new Map(),
  };

  // Erster Durchgang: Bezeichner, an die `require("obsidian")` gebunden wird.
  /** @type {Set<string>} */
  const obsidianBindings = new Set();
  /** @param {any} pattern */
  const recordPattern = (pattern) => {
    if (pattern.type === 'Identifier') obsidianBindings.add(pattern.name);
    if (pattern.type === 'ObjectPattern') {
      for (const property of pattern.properties) {
        if (property.type !== 'Property') continue;
        const key = property.key.type === 'Identifier' ? property.key.name : property.key.value;
        if (typeof key === 'string') countExport(key);
      }
    }
  };
  /** @param {string} name */
  const countExport = (name) => {
    if (index.exports.has(name)) bump(usage.exports, name);
    // Minifizierte Bezeichner werden wiederverwendet; `e.length` oder `e.setValue` ist dann
    // kein Export, sondern eine Eigenschaft von etwas anderem.
    else if (!isKnownPropertyName(index, name)) bump(usage.unknownExports, name);
  };

  walk.full(ast, (/** @type {any} */ node) => {
    if (node.type === 'VariableDeclarator' && node.init && isObsidianRequire(node.init)) {
      recordPattern(node.id);
    }
    if (
      node.type === 'AssignmentExpression' &&
      node.operator === '=' &&
      isObsidianRequire(node.right)
    ) {
      recordPattern(node.left);
    }
  });

  // Bezeichner, die auf Node-Module oder Teile davon zeigen: `var fs = require("fs")`,
  // `const { shell } = require("electron")`, `var p = fs.promises`. Ein Durchgang kann von einer
  // Bindung abhängen, die erst später im Text steht, daher bis nichts Neues mehr dazukommt.
  /** @type {Map<string, string>} */
  const nodeBindings = new Map();
  /** Ausdrücke, die nur eine Bindung füttern (`var p = fs.promises`); sie sind keine Nutzung. */
  const bindingInits = new Set();
  for (let round = 0; round < 4; round++) {
    const before = nodeBindings.size;
    walk.full(ast, (/** @type {any} */ node) => {
      let target, init;
      if (node.type === 'VariableDeclarator') [target, init] = [node.id, node.init];
      else if (node.type === 'AssignmentExpression' && node.operator === '=')
        [target, init] = [node.left, node.right];
      if (!target || !init) return;
      const source = nodePath(init, nodeBindings);
      if (source === undefined) return;
      bindingInits.add(init);
      if (target.type === 'Identifier') nodeBindings.set(target.name, source);
      if (target.type === 'ObjectPattern') {
        for (const property of target.properties) {
          if (property.type !== 'Property' || property.value.type !== 'Identifier') continue;
          const key = property.key.type === 'Identifier' ? property.key.name : property.key.value;
          if (typeof key === 'string') nodeBindings.set(property.value.name, `${source}.${key}`);
        }
      }
    });
    if (nodeBindings.size === before) break;
  }
  // Ohne `require` gibt es die Globalen von Node; wer den Namen irgendwo selbst deklariert
  // (Parameter, `var`, Funktion), meint vermutlich etwas anderes.
  const declared = declaredNames(ast);
  for (const name of NODE_GLOBALS) {
    if (!declared.has(name) && !nodeBindings.has(name)) nodeBindings.set(name, name);
  }

  // Nur das äußerste Glied einer Kette zählen: `electron.shell.openExternal`, nicht auch
  // `electron.shell` oder `electron`.
  /** @type {Set<any>} */
  const memberObjects = new Set();
  walk.full(ast, (/** @type {any} */ node) => {
    if (node.type === 'MemberExpression') {
      let inner = node.object;
      while (inner?.type === 'SequenceExpression') inner = inner.expressions.at(-1);
      memberObjects.add(inner);
    }
  });
  /**
   * Zählt `apiPath`, wenn `node` die äußerste Stelle einer Kette ist und nicht nur eine Bindung füttert.
   * @param {any} node
   */
  const countNodeApi = (node) => {
    if (memberObjects.has(node) || bindingInits.has(node)) return;
    const apiPath = nodePath(node, nodeBindings);
    if (apiPath?.includes('.') && isNodeApiPath(apiPath))
      bump(usage.nodeApi, normalizeApiPath(apiPath));
  };

  walk.full(
    ast,
    (/** @type {any} */ node, /** @type {unknown} */ _state, /** @type {string} */ visit) => {
      switch (node.type) {
        case 'CallExpression': {
          const id = requiredModule(node);
          if (
            id === undefined &&
            node.callee.type === 'Identifier' &&
            node.callee.name === 'require' &&
            node.arguments.length === 1
          ) {
            bump(usage.risks, 'require(dynamisch)');
          }
          if (id !== undefined && id !== 'obsidian') {
            const category = moduleCategory(id);
            bump(usage.modules, category);
            if (RISKY_MODULES.has(id.replace(/^node:/, ''))) bump(usage.risks, category);
          }
          if (node.callee.type === 'Identifier' && node.callee.name === 'eval') {
            bump(usage.risks, 'eval');
          }
          visitIconCall(node);
          break;
        }
        case 'Property':
          if (
            !node.computed &&
            node.key.type === 'Identifier' &&
            node.key.name === 'icon' &&
            node.value.type === 'Literal' &&
            typeof node.value.value === 'string'
          ) {
            bump(usage.icons, node.value.value);
          }
          break;
        case 'NewExpression':
          if (node.callee.type === 'Identifier' && node.callee.name === 'Function') {
            bump(usage.risks, 'new Function');
          }
          break;
        case 'Identifier':
          if (index.globalFunctions.has(node.name)) bump(usage.globals, node.name);
          // Deklarationen (`var { shell } = …`) kommen als Bezeichner mit anderer Rolle vorbei.
          if (visit !== 'Identifier') break;
          if (NODE_GLOBALS.has(node.name) && nodeBindings.get(node.name) === node.name)
            bump(usage.nodeGlobals, node.name);
          // `readFile(…)`, nachdem `const { readFile } = require("fs/promises")` gebunden hat
          countNodeApi(node);
          break;
        case 'MemberExpression':
          countNodeApi(node);
          visitMember(node);
          break;
      }
    },
  );

  /**
   * `addRibbonIcon("dice", …)`, `button.setIcon("gear")`, `setIcon(el, "gear")`.
   * @param {any} node CallExpression
   */
  function visitIconCall(node) {
    const callee =
      node.callee.type === 'SequenceExpression' ? node.callee.expressions.at(-1) : node.callee;
    const name = callee.type === 'MemberExpression' ? propertyName(callee) : callee.name;
    let arg;
    if (name === 'addRibbonIcon') arg = node.arguments[0];
    else if (name === 'setIcon') arg = node.arguments[node.arguments.length === 1 ? 0 : 1];
    if (arg?.type === 'Literal' && typeof arg.value === 'string') bump(usage.icons, arg.value);
  }

  /** @param {any} node */
  function visitMember(node) {
    const name = propertyName(node);
    if (name === undefined) return;
    const object = node.object;

    // `obsidian.Notice`, auch `(0, obsidian.setIcon)(…)`
    if (object.type === 'Identifier' && obsidianBindings.has(object.name)) {
      countExport(name);
      return;
    }
    // `Object.isEmpty`, `Math.clamp`: feste Bezeichner, nie minifiziert
    if (object.type === 'Identifier' && index.staticMembers.get(object.name)?.has(name)) {
      bump(usage.globals, `${object.name}.${name}`);
      return;
    }
    // `….vault.read`: Der Typ des Empfängers folgt aus dem Eigenschaftsnamen davor.
    const receiverProperty = object.type === 'MemberExpression' ? propertyName(object) : undefined;
    const type = receiverProperty && index.propertyTypes.get(receiverProperty);
    if (type) {
      const target = knownMembers(index, type).has(name) ? usage.members : usage.internals;
      bump(target, `${type}.${name}`);
      return;
    }
    // `el.addClass`, `arr.last`: Erweiterungen von Browser-Objekten
    if (index.globalMembers.has(name)) bump(usage.globals, `.${name}`);
  }

  return usage;
}
