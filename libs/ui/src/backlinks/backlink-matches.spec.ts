import type { LinkReference } from '@mycel/api-v2';
import { describe, expect, it } from 'vitest';
import { backlinkContext } from './backlink-matches';

function reference(original: string, offset: number): LinkReference {
  const at = (value: number) => ({ line: 0, col: value, offset: value });
  return {
    link: 'Ziel',
    original,
    position: { start: at(offset), end: at(offset + original.length) },
  };
}

describe('backlinkContext', () => {
  it('zeigt den Verweis mit Umgebung aus seiner Zeile', () => {
    const text = 'Erste Zeile\nSiehe [[Ziel]] dort.\nLetzte';
    const result = backlinkContext(text, [reference('[[Ziel]]', 18)]);
    expect(result.matches).toEqual([
      { from: 18, to: 26, before: 'Siehe ', match: '[[Ziel]]', after: ' dort.' },
    ]);
  });

  it('findet verschobene Verweise und lässt verschwundene weg', () => {
    const text = 'Neu davor. Siehe [[Ziel]].';
    const result = backlinkContext(text, [reference('[[Ziel]]', 6), reference('[[Weg]]', 0)]);
    expect(result.matches.map((match) => match.from)).toEqual([17]);
  });

  it('kürzt lange Umgebung und sammelt Eigenschaften', () => {
    const long = 'x'.repeat(100);
    const text = `${long}[[Ziel]]${long}`;
    const result = backlinkContext(text, [
      reference('[[Ziel]]', 100),
      { link: 'Ziel', original: 'Ziel', key: 'verwandt.0' },
      { link: 'Ziel', original: 'Ziel', key: 'verwandt.1' },
    ]);
    expect(result.matches[0]?.before).toBe(`…${'x'.repeat(60)}`);
    expect(result.matches[0]?.after).toBe(`${'x'.repeat(60)}…`);
    expect(result.properties).toEqual(['verwandt']);
  });
});
