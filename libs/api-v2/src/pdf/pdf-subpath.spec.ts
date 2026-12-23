import { describe, expect, it } from 'vitest';
import { pdfPageLink, parsePdfSubpath } from './pdf-subpath';

describe('Unterpfade von PDF-Links', () => {
  it('liest Seite und Höhe', () => {
    expect(parsePdfSubpath('#page=3')).toEqual({ page: 3 });
    expect(parsePdfSubpath('#height=400')).toEqual({ height: 400 });
    expect(parsePdfSubpath('#Page=2&height=300')).toEqual({ page: 2, height: 300 });
  });

  it('liest und schreibt eine zitierte Stelle', () => {
    const link = pdfPageLink('Buch.pdf', 7, { range: [4, 0, 6, 12], alias: 'Buch, S. 7' });
    expect(link).toBe('[[Buch.pdf#page=7&selection=4,0,6,12|Buch, S. 7]]');
    expect(parsePdfSubpath('#page=7&selection=4,0,6,12')).toEqual({
      page: 7,
      range: [4, 0, 6, 12],
    });
  });

  it('übergeht Unbekanntes und Unsinn', () => {
    for (const subpath of ['', '#Kapitel', '#page=0', '#page=drei', '#selection=1,2']) {
      expect(parsePdfSubpath(subpath)).toEqual({});
    }
  });

  it('baut Links auf Seiten', () => {
    expect(pdfPageLink('Buch.pdf', 7)).toBe('[[Buch.pdf#page=7]]');
  });
});
