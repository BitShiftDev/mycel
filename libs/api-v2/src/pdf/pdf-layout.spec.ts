import { describe, expect, it } from 'vitest';
import {
  anchorAt,
  clampPage,
  fitScale,
  mostVisiblePage,
  nextZoomStep,
  outputScale,
  parseZoom,
  visiblePages,
} from './pdf-layout';

const page = { width: 800, height: 1000 };

describe('Zoom', () => {
  it('passt auf Breite oder ganze Seite ein', () => {
    const view = { width: 424, height: 524 };
    expect(fitScale('page-width', page, view, 12)).toBe(0.5);
    expect(fitScale('page-fit', page, { width: 824, height: 524 }, 12)).toBe(0.5);
    expect(fitScale(2, page, view, 12)).toBe(2);
  });

  it('bleibt in den Grenzen und nimmt ohne Größe 100 %', () => {
    expect(fitScale('page-width', page, { width: 0, height: 0 }, 12)).toBe(1);
    expect(fitScale('page-width', page, { width: 30, height: 30 }, 12)).toBe(0.25);
    expect(fitScale(40, page, page, 12)).toBe(5);
  });

  it('geht in Stufen', () => {
    expect(nextZoomStep(1, 1)).toBe(1.1);
    expect(nextZoomStep(1, -1)).toBe(0.9);
    expect(nextZoomStep(0.999, 1)).toBe(1.1);
    expect(nextZoomStep(1.3, -1)).toBe(1.25);
    expect(nextZoomStep(5, 1)).toBe(5);
    expect(nextZoomStep(0.25, -1)).toBe(0.25);
  });

  it('liest nur brauchbare gespeicherte Werte', () => {
    expect(parseZoom('page-fit')).toBe('page-fit');
    expect(parseZoom(9)).toBe(5);
    for (const value of ['auto', -1, Number.NaN, null, undefined]) {
      expect(parseZoom(value)).toBeNull();
    }
  });
});

describe('Seiten im rollenden Bereich', () => {
  // Zehn Seiten zu 100 px mit 10 px Abstand.
  const boxOf = (index: number) => ({ top: 10 + index * 110, height: 100 });

  it('findet sichtbare Seiten', () => {
    expect(visiblePages(10, boxOf, 0, 100)).toEqual([0, 0]);
    expect(visiblePages(10, boxOf, 150, 360)).toEqual([1, 3]);
    expect(visiblePages(10, boxOf, 5000, 5100)).toEqual([9, 9]);
    expect(visiblePages(1, boxOf, 0, 1000)).toEqual([0, 0]);
  });

  it('nennt die Seite, die am meisten Platz einnimmt', () => {
    expect(mostVisiblePage(10, boxOf, 80, 280)).toBe(1);
    expect(mostVisiblePage(10, boxOf, 0, 230)).toBe(0);
  });

  it('merkt sich die Stelle als Anteil einer Seite', () => {
    expect(anchorAt(10, boxOf, 170)).toEqual({ index: 1, offset: 0.5 });
    expect(anchorAt(10, boxOf, 0)).toEqual({ index: 0, offset: -0.1 });
  });

  it('begrenzt Seitenzahlen', () => {
    expect([0, 3.4, 99, Number.NaN].map((value) => clampPage(value, 10))).toEqual([1, 3, 10, 1]);
  });

  it('zeichnet große Seiten gröber', () => {
    expect(outputScale({ width: 100, height: 100 }, 2)).toBe(2);
    expect(outputScale({ width: 4096, height: 4096 }, 2)).toBe(1);
  });
});
