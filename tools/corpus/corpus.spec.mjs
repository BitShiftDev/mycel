import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzePlugin } from './analyze.mjs';
import { allMembers, buildApiIndex, loadInstalledApiIndex, subtypesOf } from './api-index.mjs';
import { requiredTier, tierOfModule, isSyncApi } from './node-tiers.mjs';
import { rank, renderJson, renderMarkdown, summarizeNode } from './report.mjs';
import { selectTopPlugins } from './run.mjs';

/** Verkleinerte Typdefinitionen im Aufbau von `obsidian.d.ts`, selbst geschrieben. */
const DTS = `
import { Extension } from '@codemirror/state';
declare global {
  interface ObjectConstructor { isEmpty(object: Record<string, any>): boolean; }
  interface Array<T> { last(): T | undefined; }
  interface Element { addClass(...classes: string[]): void; remove(): void; }
  interface DomElementInfo { cls?: string; }
  function createDiv(o?: DomElementInfo | string): HTMLDivElement;
  let activeDocument: Document;
}
export class Events { on(name: string, callback: () => any): void; }
export interface DataAdapter { read(path: string): Promise<string>; }
export class FileSystemAdapter implements DataAdapter {
  read(path: string): Promise<string>;
  getBasePath(): string;
}
export class Vault extends Events { adapter: DataAdapter; read(file: TFile): Promise<string>; }
export class TFile { path: string; }
export class App { vault: Vault; }
export abstract class Plugin { app: App; addRibbonIcon(icon: string, title: string, cb: () => any): HTMLElement; }
export class Notice { constructor(message: string); }
export function setIcon(parent: HTMLElement, iconId: string): void;
export const apiVersion: string;
export interface Command { id: string; icon?: string; }
export type IconName = string;
export class NullValue { isTruthy(): boolean; }
export interface BasesEntry { value: NullValue; view: Vault; }
`;

const NATIVE = {
  interfaces: new Set(['ObjectConstructor', 'Array', 'Element']),
  names: new Set(['remove', 'push', 'value']),
};

const index = buildApiIndex(DTS, { native: NATIVE });

describe('buildApiIndex', () => {
  it('collects runtime exports but no pure types', () => {
    expect([...index.exports]).toEqual([
      ['Events', 'class'],
      ['FileSystemAdapter', 'class'],
      ['Vault', 'class'],
      ['TFile', 'class'],
      ['App', 'class'],
      ['Plugin', 'class'],
      ['Notice', 'class'],
      ['setIcon', 'function'],
      ['apiVersion', 'const'],
      ['NullValue', 'class'],
    ]);
  });

  it('maps unambiguous property names to their types', () => {
    expect(index.propertyTypes.get('vault')).toBe('Vault');
    expect(index.propertyTypes.get('app')).toBe('App');
    expect(index.propertyTypes.get('adapter')).toBe('DataAdapter');
    // Methoden liefern keinen Eigenschaftstyp.
    expect(index.propertyTypes.has('addRibbonIcon')).toBe(false);
    // Native Namen und CodeMirror-Namen sagen nichts über den Typ.
    expect(index.propertyTypes.has('value')).toBe(false);
    expect(index.propertyTypes.has('view')).toBe(false);
  });

  it('separates global helpers from option objects', () => {
    expect([...index.globalFunctions]).toEqual(['createDiv', 'activeDocument']);
    expect([...(index.staticMembers.get('Object') ?? [])]).toEqual(['isEmpty']);
    expect([...index.globalMembers.keys()]).toEqual(['last', 'addClass', 'remove']);
  });

  it('resolves inherited members and subtypes', () => {
    expect(allMembers(index, 'Vault')).toEqual(new Set(['adapter', 'read', 'on']));
    expect(subtypesOf(index, 'DataAdapter')).toEqual(new Set(['FileSystemAdapter']));
  });
});

describe('analyzePlugin', () => {
  it('counts obsidian exports, typed members, internals and globals', () => {
    const usage = analyzePlugin(
      `"use strict";
      var o = require("obsidian"), fs = require("fs"), cm = require("@codemirror/view");
      var { Notice: N, Modal } = require("obsidian");
      module.exports = class extends o.Plugin {
        async onload() {
          this.addRibbonIcon("dice", "x", () => new o.Notice("hi"));
          (0, o.setIcon)(createDiv(), "gear");
          this.addCommand({ id: "a", icon: "calendar" });
          await this.app.vault.read(f);
          this.app.vault.adapter.getBasePath();
          this.app.plugins.plugins["x"];
          this.app.vault.on("modify", () => {});
          [1].last(); el.addClass("a"); el.remove();
          Object.isEmpty({}); activeDocument.body;
          eval("1");
          o.push(1);
        }
      };`,
      index,
    );

    expect(Object.fromEntries(usage.exports)).toEqual({
      Plugin: 1,
      Notice: 2,
      setIcon: 1,
    });
    expect(Object.fromEntries(usage.unknownExports)).toEqual({ Modal: 1 });
    expect(Object.fromEntries(usage.members)).toEqual({
      'App.vault': 3,
      'Vault.read': 1,
      'Vault.adapter': 1,
      'DataAdapter.getBasePath': 1,
      'Vault.on': 1,
    });
    expect(Object.fromEntries(usage.internals)).toEqual({ 'App.plugins': 1 });
    expect(Object.fromEntries(usage.globals)).toEqual({
      createDiv: 1,
      '.last': 1,
      '.addClass': 1,
      '.remove': 1,
      'Object.isEmpty': 1,
      activeDocument: 1,
    });
    expect(Object.fromEntries(usage.modules)).toEqual({ 'node:fs': 1, '@codemirror/view': 1 });
    expect(Object.fromEntries(usage.risks)).toEqual({ 'node:fs': 1, eval: 1 });
    expect(Object.fromEntries(usage.icons)).toEqual({ dice: 1, gear: 1, calendar: 1 });
  });

  it('finds the binding behind an esbuild __toESM wrapper', () => {
    const usage = analyzePlugin(
      'var import_obsidian = __toESM(require("obsidian")); new import_obsidian.Notice("x");',
      index,
    );
    expect(Object.fromEntries(usage.exports)).toEqual({ Notice: 1 });
  });

  it('counts Node and Electron calls through every way a bundle binds them', () => {
    const usage = analyzePlugin(
      `var fs = require("fs"), path = require("node:path");
      var import_electron = __toESM(require("electron"));
      var { shell, ipcRenderer: ipc } = require("electron");
      var fsp = fs.promises;
      var { readFile } = fs.promises;
      fs.readFileSync(a); fs.readFileSync(b); fs.promises.writeFile(c, d); fsp.stat(e);
      readFile(f); path.join("a", "b");
      shell.openExternal(u); (0, import_electron.default.remote.dialog.showOpenDialog)({});
      ipc.sendSync("x"); require("child_process").execSync("ls");
      process.platform; process.env.HOME; Buffer.from("x"); global.x = 1;`,
      index,
    );
    expect(Object.fromEntries(usage.nodeApi)).toEqual({
      'fs.readFileSync': 2,
      'fs.promises.writeFile': 1,
      'fs.promises.stat': 1,
      'fs.promises.readFile': 1,
      'path.join': 1,
      'electron.shell.openExternal': 1,
      'electron.remote.dialog.showOpenDialog': 1,
      'electron.ipcRenderer.sendSync': 1,
      'child_process.execSync': 1,
      'process.platform': 1,
      'process.env': 1,
      'Buffer.from': 1,
    });
    expect(Object.fromEntries(usage.nodeGlobals)).toEqual({ process: 2, Buffer: 1, global: 1 });
  });

  it('ignores look-alikes: bundled packages, property names, locally bound names', () => {
    const usage = analyzePlugin(
      `var d = require("lodash.debounce"); d.cancel();
      x.process = 1; y.Buffer; var o = { process: 1 };
      function f(process) { return process.env; }`,
      index,
    );
    expect(usage.nodeApi.size).toBe(0);
    expect(usage.nodeGlobals.size).toBe(0);
  });

  it('flags require calls with a computed module name', () => {
    const usage = analyzePlugin('var m = "f" + "s"; require(m); require("fs");', index);
    expect(Object.fromEntries(usage.risks)).toEqual({ 'require(dynamisch)': 1, 'node:fs': 1 });
  });

  it('parses ES modules as a fallback', () => {
    const usage = analyzePlugin('import x from "y"; export default 1; createDiv();', index);
    expect(Object.fromEntries(usage.globals)).toEqual({ createDiv: 1 });
  });

  it('analyzes the sample plugin against the installed obsidian.d.ts', () => {
    const { index: real, version } = loadInstalledApiIndex();
    const source = readFileSync(
      new URL('../../libs/compat-obsidian/test-fixtures/sample-plugin/main.js', import.meta.url),
      'utf8',
    );
    const usage = analyzePlugin(source, real);

    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect([...usage.exports.keys()]).toEqual(
      expect.arrayContaining(['Plugin', 'Notice', 'Modal', 'PluginSettingTab', 'Setting']),
    );
    expect(usage.unknownExports.size).toBe(0);
    expect(usage.icons.get('dice')).toBe(1);
  });
});

describe('report', () => {
  const usage = (exports) => ({
    ...Object.fromEntries(
      [
        'unknownExports',
        'members',
        'internals',
        'globals',
        'modules',
        'nodeApi',
        'nodeGlobals',
        'risks',
        'icons',
      ].map((key) => [key, new Map()]),
    ),
    exports: new Map(Object.entries(exports)),
  });
  const results = [
    { id: 'a', name: 'A', downloads: 10, usage: usage({ Notice: 3, Plugin: 1 }) },
    { id: 'b', name: 'B | b', downloads: 5, usage: usage({ Plugin: 1 }) },
    { id: 'c', name: 'C', downloads: 1, error: 'HTTP 404' },
  ];

  it('ranks by number of plugins, then by uses', () => {
    expect(rank(results).exports).toEqual([
      { key: 'Plugin', plugins: 2, uses: 2 },
      { key: 'Notice', plugins: 1, uses: 3 },
    ]);
  });

  it('renders Markdown and JSON', () => {
    const ranking = rank(results);
    const markdown = renderMarkdown({ results, ranking, apiVersion: '1.0.0', date: '2026-11-30' });
    expect(markdown).toContain('2 von 3 Plugins analysiert');
    expect(markdown).toContain('| `Plugin` | 2 | 2 |');
    expect(markdown).toContain('| B \\| b (`b`) | 5 | analysiert |');
    expect(markdown).toContain('Fehler: HTTP 404');

    const json = JSON.parse(renderJson({ results, ranking, apiVersion: '1.0.0', date: 'x' }));
    expect(json.plugins[0].usage.exports).toEqual({ Notice: 3, Plugin: 1 });
    expect(json.plugins[2]).toEqual({ id: 'c', name: 'C', downloads: 1, error: 'HTTP 404' });
    expect(json.node.tiers[0]).toMatchObject({ tier: 'none', plugins: 2 });
  });

  it('summarizes the Node stages cumulatively and counts synchronous callers', () => {
    const withNode = (modules, nodeApi) => ({
      id: 'x',
      name: 'X',
      downloads: 1,
      usage: {
        ...usage({}),
        modules: new Map(modules.map((m) => [m, 1])),
        nodeApi: new Map(Object.entries(nodeApi)),
      },
    });
    const all = [
      ...results,
      withNode(['node:path'], { 'path.join': 2 }),
      withNode(['node:fs'], { 'fs.readFileSync': 3, 'fs.promises.stat': 1 }),
      withNode(['electron', 'node:fs'], { 'electron.ipcRenderer.sendSync': 1 }),
      withNode(['node:net'], {}),
      {
        ...withNode(['node:readline'], {}),
        usage: {
          ...withNode(['node:readline'], {}).usage,
          nodeGlobals: new Map([['Buffer', 1]]),
          risks: new Map([['require(dynamisch)', 1]]),
        },
      },
      {
        ...withNode([], {}),
        usage: { ...withNode([], {}).usage, nodeGlobals: new Map([['process', 2]]) },
      },
    ];
    const summary = summarizeNode(all, rank(all));
    const by = Object.fromEntries(summary.tiers.map((t) => [t.tier, [t.plugins, t.cumulative]]));
    expect(summary.analyzed).toBe(8);
    expect(by.none).toEqual([3, 3]);
    expect(by.pure).toEqual([1, 4]);
    expect(by.fs).toEqual([1, 5]);
    expect(by.electron).toEqual([1, 6]);
    expect(by.open).toEqual([1, 7]);
    expect(by.unsupported).toEqual([1, 8]);
    expect(summary.globalsOnly).toBe(1);
    expect(summary.dynamicRequire).toBe(1);
    expect(summary.openModules.map((e) => e.key)).toEqual(['node:readline']);
    expect(summary.syncPlugins).toBe(2);
    expect(summary.syncApis.map((e) => e.key)).toEqual([
      'fs.readFileSync',
      'electron.ipcRenderer.sendSync',
    ]);
    const markdown = renderMarkdown({
      results: all,
      ranking: rank(all),
      apiVersion: '1.0.0',
      date: '2026-12-21',
    });
    expect(markdown).toContain('## Stufen der Node-Shim-Schicht');
    expect(markdown).toContain('| C: fs |');
    expect(markdown).toContain('| `fs.readFileSync` | 1 | 3 |');
  });
});

describe('node tiers', () => {
  it('assigns modules to the stages of the plan', () => {
    expect(tierOfModule('node:path')).toBe('pure');
    expect(tierOfModule('node:fs/promises')).toBe('fs');
    expect(tierOfModule('electron')).toBe('electron');
    expect(tierOfModule('@electron/remote')).toBe('electron');
    expect(tierOfModule('node:child_process')).toBe('process');
    expect(tierOfModule('node:https')).toBe('net');
    expect(tierOfModule('node:net')).toBe('unsupported');
    expect(tierOfModule('better-sqlite3/build/Release/x.node')).toBe('unsupported');
    expect(tierOfModule('node:readline')).toBe('open');
    expect(tierOfModule('@codemirror/view')).toBe('none');
    expect(tierOfModule('lodash')).toBe('none');
  });

  it('takes the highest stage a plugin needs', () => {
    expect(requiredTier([])).toBe('none');
    expect(requiredTier(['node:path', '@codemirror/view'])).toBe('pure');
    expect(requiredTier(['node:fs', 'node:path'])).toBe('fs');
    expect(requiredTier(['node:fs', 'electron'])).toBe('electron');
    expect(requiredTier(['node:fs', 'node:child_process', 'node:net'])).toBe('unsupported');
  });

  it('recognises synchronous names', () => {
    expect(isSyncApi('fs.readFileSync')).toBe(true);
    expect(isSyncApi('electron.ipcRenderer.sendSync')).toBe(true);
    expect(isSyncApi('fs.promises.readFile')).toBe(false);
    expect(isSyncApi('fs.readFile')).toBe(false);
  });
});

describe('selectTopPlugins', () => {
  it('sorts by downloads and treats missing stats as zero', () => {
    const plugins = [
      { id: 'a', name: 'A', repo: 'x/a' },
      { id: 'b', name: 'B', repo: 'x/b' },
      { id: 'c', name: 'C', repo: 'x/c' },
    ];
    const top = selectTopPlugins(plugins, { a: { downloads: 5 }, c: { downloads: 9 } }, 2);
    expect(top.map((p) => [p.id, p.downloads])).toEqual([
      ['c', 9],
      ['a', 5],
    ]);
  });
});
