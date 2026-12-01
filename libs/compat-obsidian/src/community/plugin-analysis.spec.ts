import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzePluginSource } from './plugin-analysis';

describe('analyzePluginSource', () => {
  it('finds nothing in the sample plugin, which only uses the plugin API', () => {
    const source = readFileSync(
      join(process.cwd(), 'libs/compat-obsidian/test-fixtures/sample-plugin/main.js'),
      'utf8',
    );
    expect(analyzePluginSource(source)).toEqual([]);
  });

  it('maps required Node and Electron modules', () => {
    const source = [
      'var cp = require("child_process");',
      "var fs = require('node:fs/promises');",
      'var h = require(`https`);',
      'var e = require("electron");',
      'var o = require("obsidian");',
    ].join('\n');
    expect(analyzePluginSource(source)).toEqual(['process', 'filesystem', 'network', 'electron']);
  });

  it('recognises network access and generated code in minified bundles', () => {
    expect(analyzePluginSource('(0,o.requestUrl)({url:t})')).toEqual(['network']);
    expect(analyzePluginSource('await fetch(u)')).toEqual(['network']);
    expect(analyzePluginSource('new WebSocket(u)')).toEqual(['network']);
    expect(analyzePluginSource('var f=new Function("a","return a")')).toEqual(['dynamic-code']);
    expect(analyzePluginSource('eval(code)')).toEqual(['dynamic-code']);
  });

  it('ignores names that only look similar', () => {
    expect(analyzePluginSource('prefetch(x); evaluate(y); requestUrlish; require("fsx")')).toEqual(
      [],
    );
  });
});
