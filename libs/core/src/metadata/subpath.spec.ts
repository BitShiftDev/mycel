import { describe, expect, it } from 'vitest';
import type { CachedMetadata, HeadingCache, Pos } from './cached-metadata';
import { resolveSubpath } from './subpath';

/** Position über ganze Zeilen; Spalten und Offsets sind für die Tests egal. */
function lines(start: number, end: number): Pos {
  return {
    start: { line: start, col: 0, offset: start * 10 },
    end: { line: end, col: 5, offset: end * 10 + 5 },
  };
}

function heading(text: string, level: number, line: number): HeadingCache {
  return { heading: text, level, position: lines(line, line) };
}

const cache: CachedMetadata = {
  headings: [
    heading('Kapitel A', 1, 0),
    heading('Einleitung', 2, 2),
    heading('Details', 3, 4),
    heading('Kapitel B', 1, 6),
    heading('Einleitung', 2, 8),
  ],
  blocks: { abc: { id: 'abc', position: lines(10, 10) } },
  listItems: [{ parent: -10, position: lines(10, 10) }],
  footnotes: [{ id: '1', position: lines(12, 12) }],
};

describe('resolveSubpath', () => {
  it('findet eine Überschrift bis zur nächsten auf gleicher Ebene', () => {
    const result = resolveSubpath(cache, '#Kapitel A');
    expect(result?.type).toBe('heading');
    expect(result?.start.line).toBe(0);
    expect(result?.end?.line).toBe(6);
  });

  it('reicht bei der letzten Überschrift bis zum Ende', () => {
    expect(resolveSubpath(cache, '#Einleitung')?.end?.line).toBe(6);
    expect(resolveSubpath(cache, '#Kapitel B#Einleitung')?.end).toBeNull();
  });

  it('löst verschachtelte Pfade unterhalb der vorigen Überschrift auf', () => {
    expect(resolveSubpath(cache, '#Kapitel B#Einleitung')?.start.line).toBe(8);
    expect(resolveSubpath(cache, '#Kapitel A#Details')?.start.line).toBe(4);
    expect(resolveSubpath(cache, '#Kapitel B#Details')).toBeNull();
  });

  it('vergleicht ohne Satzzeichen und Groß- und Kleinschreibung', () => {
    expect(resolveSubpath(cache, '#kapitel  a')?.start.line).toBe(0);
  });

  it('findet Blöcke samt Listenpunkt', () => {
    const result = resolveSubpath(cache, '#^abc');
    expect(result).toMatchObject({ type: 'block', start: { line: 10 } });
    expect(result?.type === 'block' && result.list?.parent).toBe(-10);
  });

  it('findet Fußnoten', () => {
    expect(resolveSubpath(cache, '#[^1]')).toMatchObject({ type: 'footnote' });
  });

  it('liefert null für Unbekanntes', () => {
    expect(resolveSubpath(cache, '#^fehlt')).toBeNull();
    expect(resolveSubpath(cache, '#Fehlt')).toBeNull();
    expect(resolveSubpath(cache, '#')).toBeNull();
    expect(resolveSubpath({}, '#Kapitel A')).toBeNull();
  });
});
