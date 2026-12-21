import { describe, expect, it } from 'vitest';
import type { ReferenceCache } from './cached-metadata';
import { iterateCacheRefs, iterateRefs } from './references';

const position = {
  start: { line: 0, col: 0, offset: 0 },
  end: { line: 0, col: 5, offset: 5 },
};
const ref = (link: string): ReferenceCache => ({ link, original: `[[${link}]]`, position });

describe('iterateRefs', () => {
  it('geht alle Verweise durch und bricht bei true ab', () => {
    const seen: string[] = [];
    expect(iterateRefs([ref('a'), ref('b')], (r) => void seen.push(r.link))).toBe(false);
    expect(seen).toEqual(['a', 'b']);
    expect(iterateRefs([ref('a'), ref('b'), ref('c')], (r) => r.link === 'b')).toBe(true);
  });

  it('nimmt bei iterateCacheRefs erst Links, dann Einbettungen', () => {
    const seen: string[] = [];
    const cache = { links: [ref('a')], embeds: [ref('bild.png')], frontmatterLinks: [] };
    expect(iterateCacheRefs(cache, (r) => void seen.push(r.link))).toBe(false);
    expect(seen).toEqual(['a', 'bild.png']);
    expect(iterateCacheRefs({}, () => true)).toBe(false);
    expect(iterateCacheRefs(cache, (r) => r.link === 'bild.png')).toBe(true);
  });
});
