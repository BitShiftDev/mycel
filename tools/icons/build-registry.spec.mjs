import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildRegistrySource, OUTPUT_FILE, packShapes, readIconSet } from './build-registry.mjs';

const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M2 2h20"/></svg>';

describe('buildRegistrySource', () => {
  it('writes icons and aliases sorted by name', () => {
    const source = buildRegistrySource(
      { x: { aliases: ['cross'] }, 'arrow-up': {} },
      new Map([
        ['x', `${svg}\n`],
        ['arrow-up', svg],
      ]),
    );
    expect(source.indexOf("'arrow-up'")).toBeLessThan(source.indexOf('  x:'));
    expect(source).toContain(
      `export const ICON_SVG_OPEN =\n  '<svg xmlns="http://www.w3.org/2000/svg">';`,
    );
    expect(source).toContain(`  x:\n    'M2 2h20',`);
    expect(source).toContain("  cross: 'x',");
  });

  it('rejects icons missing from the manifest and manifest entries without file', () => {
    expect(() => buildRegistrySource({}, new Map([['x', svg]]))).toThrow(/fehlt in icons.json/);
    expect(() => buildRegistrySource({ x: {} }, new Map())).toThrow(/keine SVG-Datei/);
  });

  it('rejects aliases that collide with names or other aliases', () => {
    const svgs = new Map([
      ['x', svg],
      ['check', svg],
    ]);
    expect(() => buildRegistrySource({ x: { aliases: ['check'] }, check: {} }, svgs)).toThrow(
      /Alias "check"/,
    );
    expect(() =>
      buildRegistrySource({ x: { aliases: ['a'] }, check: { aliases: ['a'] } }, svgs),
    ).toThrow(/Alias "a"/);
  });

  it('rejects icons whose <svg> element differs from the others', () => {
    const other = '<svg xmlns="http://www.w3.org/2000/svg" fill="red"><path d="M2 2h20"/></svg>';
    expect(() =>
      buildRegistrySource(
        { a: {}, b: {} },
        new Map([
          ['a', svg],
          ['b', other],
        ]),
      ),
    ).toThrow(/Icon "b" hat ein anderes <svg>-Element als "a"/);
    expect(() => buildRegistrySource({ a: {} }, new Map([['a', '<path/>']]))).toThrow(
      /kein einzelnes <svg>-Element/,
    );
  });

  it('keeps only the data of paths and separates the shapes', () => {
    expect(packShapes('<path d="M6 7l5 5"/><circle cx="6" cy="6" r="2"/><path d="M6 8v7"/>')).toBe(
      'M6 7l5 5|<circle cx="6" cy="6" r="2"/>|M6 8v7',
    );
  });

  it('matches the checked-in module', () => {
    const { manifest, svgs } = readIconSet();
    expect(readFileSync(OUTPUT_FILE, 'utf8')).toBe(buildRegistrySource(manifest, svgs));
  });
});
