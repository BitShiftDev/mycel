import { describe, expect, it } from 'vitest';
import { loadedWith, staticImports } from './check-start-bundle.mjs';

describe('staticImports', () => {
  it('finds what loads together, not what follows on demand', () => {
    const source = `
      import{a}from"./a.js";import"./b.js";export{c}from"./c.js";export*from"./d.js";
      import fs from"node:fs";const later=()=>import("./later.js");export{later};
    `;
    expect(staticImports(source)).toEqual(['a.js', 'b.js', 'c.js', 'd.js']);
  });
});

describe('loadedWith', () => {
  it('follows imports and counts shared and circular files once', () => {
    const files = {
      'main.js': 'import"./shared.js"',
      'start.js': 'import"./shared.js";import"./app.js"',
      'app.js': 'import"./start.js";import("./later.js")',
      'shared.js': '',
    };
    const read = (/** @type {string} */ file) => files[/** @type {keyof typeof files} */ (file)];
    expect(loadedWith(['main.js', 'styles.css', 'start.js'], read)).toEqual([
      'main.js',
      'styles.css',
      'start.js',
      'shared.js',
      'app.js',
    ]);
  });
});
