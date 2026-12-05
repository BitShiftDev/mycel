import { describe, expect, it } from 'vitest';
import {
  getFrontMatterInfo,
  parseYaml,
  stringifyYaml,
  updateFrontMatter,
  updateYamlValue,
} from './frontmatter';

describe('getFrontMatterInfo', () => {
  it('finds a closed block and its offsets', () => {
    const content = '---\ntitle: A\ntags: [x]\n---\nText';
    const info = getFrontMatterInfo(content);
    expect(info.exists).toBe(true);
    expect(info.frontmatter).toBe('title: A\ntags: [x]');
    expect(content.slice(info.from, info.to)).toBe(info.frontmatter);
    expect(content.slice(info.contentStart)).toBe('Text');
  });

  it('handles an empty block and Windows line endings', () => {
    expect(getFrontMatterInfo('---\n---\nText')).toMatchObject({
      exists: true,
      frontmatter: '',
      contentStart: 8,
    });
    const crlf = '---\r\na: 1\r\n---\r\nText';
    const info = getFrontMatterInfo(crlf);
    expect(info.frontmatter).toBe('a: 1');
    expect(crlf.slice(info.contentStart)).toBe('Text');
  });

  it('accepts a closing fence at the end of the file', () => {
    const info = getFrontMatterInfo('---\na: 1\n---');
    expect(info).toMatchObject({ exists: true, frontmatter: 'a: 1', contentStart: 12 });
  });

  it('ignores open blocks and fences that are not at the start', () => {
    expect(getFrontMatterInfo('---\na: 1\nkein Ende').exists).toBe(false);
    expect(getFrontMatterInfo('\n---\na: 1\n---\n').exists).toBe(false);
    expect(getFrontMatterInfo('Text').exists).toBe(false);
  });
});

describe('YAML helpers', () => {
  it('parse and stringify round-trip without folding long lines', () => {
    const long = 'x'.repeat(120);
    const yaml = stringifyYaml({ title: long, tags: ['a', 'b'] });
    expect(yaml).toBe(`title: ${long}\ntags:\n  - a\n  - b\n`);
    expect(parseYaml(yaml)).toEqual({ title: long, tags: ['a', 'b'] });
  });
});

describe('updateFrontMatter', () => {
  it('changes values and keeps the body', () => {
    const result = updateFrontMatter('---\ntitle: Alt\nalt: 1\n---\n# Text\n', (fm) => {
      fm['title'] = 'Neu';
      delete fm['alt'];
    });
    expect(result).toBe('---\ntitle: Neu\n---\n# Text\n');
  });

  it('adds a block to notes without frontmatter only when something was set', () => {
    expect(updateFrontMatter('Text', () => undefined)).toBe('Text');
    expect(updateFrontMatter('Text', (fm) => (fm['a'] = 1))).toBe('---\na: 1\n---\nText');
  });

  it('keeps Windows line endings', () => {
    const result = updateFrontMatter('---\r\na: 1\r\n---\r\nText', (fm) => (fm['b'] = 2));
    expect(result).toBe('---\r\na: 1\r\nb: 2\r\n---\r\nText');
  });

  it('throws on invalid YAML and on non-mapping frontmatter', () => {
    expect(() => updateFrontMatter('---\na: [\n---\n', () => undefined)).toThrow();
    expect(() => updateFrontMatter('---\n- a\n---\n', () => undefined)).toThrow(/Zuordnung/);
  });
});

describe('updateYamlValue', () => {
  const yaml = '# Bücher\nviews:\n  - type: table # so\n    name: A\n    eigen: 1\n';

  it('ändert nur die genannte Stelle und lässt Kommentare stehen', () => {
    const result = updateYamlValue(yaml, ['views', 0, 'limit'], 5);
    expect(result).toContain('# Bücher');
    expect(result).toContain('type: table # so');
    expect(parseYaml(result)).toEqual({
      views: [{ type: 'table', name: 'A', eigen: 1, limit: 5 }],
    });
  });

  it('entfernt mit `undefined` und legt in leeren Dateien an', () => {
    expect(parseYaml(updateYamlValue(yaml, ['views', 0, 'eigen'], undefined))).toEqual({
      views: [{ type: 'table', name: 'A' }],
    });
    expect(parseYaml(updateYamlValue('', ['views'], [{ type: 'table' }]))).toEqual({
      views: [{ type: 'table' }],
    });
  });

  it('wirft bei Syntaxfehlern', () => {
    expect(() => updateYamlValue('a: [', ['b'], 1)).toThrow();
  });
});
