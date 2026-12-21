import { describe, expect, it, vi } from 'vitest';
import { evaluateCommonJs } from './evaluate-common-js';
import { createPluginRequire, PluginModuleNotFoundError } from './plugin-require';

const obsidianModule = { Plugin: class {} };
const codemirrorView = { EditorView: class {} };

function setup() {
  const nativeRequire = vi.fn((id: string) => ({ native: id }));
  const require = createPluginRequire({
    pluginId: 'sample-plugin',
    obsidianModule,
    sharedModules: new Map([['@codemirror/view', codemirrorView]]),
    nativeRequire,
  });
  return { require, nativeRequire };
}

describe('createPluginRequire', () => {
  it('returns the compatibility module for "obsidian"', () => {
    expect(setup().require('obsidian')).toBe(obsidianModule);
  });

  it('returns the one shared CodeMirror instance', () => {
    expect(setup().require('@codemirror/view')).toBe(codemirrorView);
  });

  it('rejects CodeMirror packages the host does not share', () => {
    expect(() => setup().require('@codemirror/lint')).toThrow(PluginModuleNotFoundError);
  });

  it.each([
    'electron',
    'original-fs',
    'fs',
    'fs/promises',
    'node:path',
    'child_process',
    'constants',
    'tls',
    'vm',
  ])('passes %s to the native require', (id) => {
    const { require, nativeRequire } = setup();
    expect(require(id)).toEqual({ native: id });
    expect(nativeRequire).toHaveBeenCalledWith(id);
  });

  it('names plugin and module for anything else', () => {
    expect(() => setup().require('lodash')).toThrow(/"sample-plugin".*"lodash"/);
  });
});

describe('evaluateCommonJs', () => {
  it('runs main.js with the plugin require and returns its default export', () => {
    const source = `
      const { Plugin } = require('obsidian');
      class SamplePlugin extends Plugin {}
      module.exports = { default: SamplePlugin };
    `;
    const exports = evaluateCommonJs(source, setup().require, 'plugin:sample-plugin/main.js') as {
      default: new () => unknown;
    };

    expect(new exports.default()).toBeInstanceOf(obsidianModule.Plugin);
  });
});

describe('@electron/remote', () => {
  it('bekommt dieselbe begrenzte Brücke wie electron.remote', () => {
    const native = { ipcRenderer: { sendSync: vi.fn(), invoke: vi.fn() } };
    const require = createPluginRequire({
      pluginId: 'sample-plugin',
      obsidianModule,
      sharedModules: new Map(),
      nativeRequire: () => native,
    });
    const electron = require('electron') as { remote: unknown };
    expect(require('@electron/remote')).toBe(electron.remote);
  });
});
