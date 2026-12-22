// Sonde für den Tiefentest (`npm run smoke -- --deep`): ein Community-Plugin, das vor dem
// geprüften Plugin lädt und mitschreibt, welche Teile der API ein Plugin sucht und nicht findet.
//
// Dafür hängt es über jede Klasse der Kompatibilitätsschicht, also zwischen ihren obersten
// Prototyp und `Object.prototype`, einen Proxy. Eigenschaften, die es gibt, erreichen ihn nie;
// jeder Zugriff auf eine fehlende läuft hindurch. Private Felder (`#x`) stört das nicht, weil die
// Objekte selbst bleiben, was sie sind. Gezählt wird nur, was direkt aus Plugin-Code kommt.
'use strict';
const obsidian = require('obsidian');

/** Sucht die Laufzeit selbst ab, ohne dass ein Plugin etwas vermisst. */
const IGNORED = new Set(['then', 'toJSON', '$$typeof', 'nodeType', 'asymmetricMatch']);

/** Name der Klasse oder des Objekts je Prototyp. */
const labels = new Map();
/** Klasse → Eigenschaft → gesucht über `in` (`true`) oder gelesen (`false`). */
const missing = new Map();

function labelOf(receiver) {
  let own = true;
  for (let proto = receiver; proto; proto = Object.getPrototypeOf(proto)) {
    const label = labels.get(proto);
    if (label) return { label, own };
    // Alles zwischen dem Objekt und der bekannten Klasse ist eine Unterklasse des Plugins.
    if (proto !== receiver) own = false;
  }
  return null;
}

/** Ob die Zeile, die den Zugriff auslöst, in `main.js` eines anderen Plugins steht. */
function calledByPlugin() {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 4;
  const lines = (new Error().stack ?? '').split('\n');
  Error.stackTraceLimit = limit;
  const caller = lines.slice(1).find((line) => !line.includes('plugin:mycel-probe'));
  return caller !== undefined && caller.includes('plugin:');
}

function note(receiver, name, viaIn) {
  if (typeof name !== 'string' || IGNORED.has(name)) return;
  const found = labelOf(receiver);
  if (!found) return;
  // Was eine Unterklasse an sich selbst sucht, ist meist ihr eigenes, noch leeres Feld.
  const key = found.own ? found.label : `${found.label} (Unterklasse)`;
  const names = missing.get(key);
  if (names?.has(name) || !calledByPlugin()) return;
  if (names) names.set(name, viaIn);
  else missing.set(key, new Map([[name, viaIn]]));
}

const sentinel = new Proxy(Object.create(Object.prototype), {
  get(target, name, receiver) {
    if (!(name in Object.prototype)) note(receiver, name, false);
    return Reflect.get(target, name, receiver);
  },
});

/** Merkt sich den Namen und hängt die Sonde an das obere Ende der Prototypenkette. */
function watch(value, label) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return;
  let proto = Object.getPrototypeOf(value);
  if (proto === null || proto === sentinel) return;
  if (proto === Object.prototype) {
    // Ein schlichtes Objekt: Die Sonde gilt nur für dieses eine.
    if (!Object.isExtensible(value) || Array.isArray(value)) return;
    labels.set(value, label);
    Object.setPrototypeOf(value, sentinel);
    return;
  }
  if (!labels.has(proto)) labels.set(proto, label);
  watchPrototype(proto);
}

function watchPrototype(proto) {
  let top = proto;
  for (;;) {
    const next = Object.getPrototypeOf(top);
    if (next === null || next === sentinel) return;
    if (next === Object.prototype) break;
    top = next;
  }
  // Eingebaute Klassen (Map, HTMLElement …) sind für alle da und bleiben unberührt.
  const native = Function.prototype.toString.call(top.constructor ?? Object).includes('[native');
  if (!native && Object.isExtensible(top)) Object.setPrototypeOf(top, sentinel);
}

function safely(read) {
  try {
    return read();
  } catch {
    return null;
  }
}

/** Beobachtet jedes Objekt, das unter `source` hängt, etwa `app.commands`. */
function watchMembers(source, label) {
  const names = new Set();
  for (let proto = source; proto && proto !== sentinel; proto = Object.getPrototypeOf(proto)) {
    if (proto === Object.prototype) break;
    for (const name of Object.getOwnPropertyNames(proto)) names.add(name);
  }
  for (const name of names) {
    if (name === 'constructor' || name === 'app' || name.startsWith('_')) continue;
    const value = safely(() => source[name]);
    if (value === null || typeof value !== 'object' || value instanceof Node) continue;
    watch(value, `${label}.${name}`);
  }
}

module.exports = class ProbePlugin extends obsidian.Plugin {
  onload() {
    for (const [name, value] of Object.entries(obsidian)) {
      if (typeof value !== 'function' || !value.prototype) continue;
      if (!/^[A-Z]/.test(name)) continue;
      labels.set(value.prototype, name);
      watchPrototype(value.prototype);
    }
    const { app } = this;
    watchMembers(app, 'app');
    watchMembers(app.workspace, 'workspace');
    for (const [id, plugin] of Object.entries(app.internalPlugins.plugins)) {
      watch(plugin, 'internalPlugin');
      watch(plugin.instance, `internalPlugin(${id}).instance`);
    }
    const views = () =>
      app.workspace.iterateAllLeaves((leaf) => {
        watch(leaf.view, `view(${leaf.view?.getViewType?.()})`);
        if (leaf.view?.editor) {
          watch(leaf.view.editor, 'Editor');
          watch(leaf.view.editMode, 'MarkdownEditView');
          watch(leaf.view.metadataEditor, 'MetadataEditor');
        }
      });
    app.workspace.onLayoutReady(views);
    this.registerEvent(app.workspace.on('layout-change', views));
    this.registerEvent(app.workspace.on('file-open', views));

    window.mycelProbe = {
      missing: () =>
        [...missing].flatMap(([label, names]) =>
          [...names.keys()].map((name) => `${label}.${name}`),
        ),
    };
  }
};
