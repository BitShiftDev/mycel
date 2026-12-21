import { describe, expect, it } from 'vitest';
import {
  FIT_MARGIN,
  MAX_SCALE,
  MIN_SCALE,
  centered,
  clampPan,
  fitScale,
  fitted,
  formatScale,
  panBy,
  toggleZoom,
  wheelFactor,
  zoomTo,
} from './image-view-model';

const viewport = { width: 1000, height: 800 };

describe('fitScale', () => {
  it('passt große Bilder samt Rand ein', () => {
    const image = { width: 4000, height: 1000 };
    expect(fitScale(image, viewport)).toBeCloseTo((1000 - 2 * FIT_MARGIN) / 4000);
  });

  it('nimmt die engere Richtung', () => {
    const image = { width: 1000, height: 4000 };
    expect(fitScale(image, viewport)).toBeCloseTo((800 - 2 * FIT_MARGIN) / 4000);
  });

  it('rechnet kleine Bilder nicht hoch', () => {
    expect(fitScale({ width: 200, height: 100 }, viewport)).toBe(1);
  });

  it('bleibt beim Mindestmaßstab', () => {
    expect(fitScale({ width: 1_000_000, height: 10 }, viewport)).toBe(MIN_SCALE);
  });

  it('gibt bei leeren Maßen 1 zurück', () => {
    expect(fitScale({ width: 0, height: 0 }, viewport)).toBe(1);
  });
});

describe('fitted und centered', () => {
  it('stellt das Bild mittig', () => {
    expect(centered({ width: 200, height: 100 }, viewport, 1)).toEqual({
      scale: 1,
      x: 400,
      y: 350,
    });
    const t = fitted({ width: 2000, height: 2000 }, viewport);
    expect(t.x + (2000 * t.scale) / 2).toBeCloseTo(500);
    expect(t.y + (2000 * t.scale) / 2).toBeCloseTo(400);
  });
});

describe('zoomTo', () => {
  const image = { width: 4000, height: 3000 };

  it('hält den Bildpunkt unter dem Zeiger fest', () => {
    const start = { scale: 0.5, x: -500, y: -300 };
    const anchor = { x: 300, y: 200 };
    const before = { x: (anchor.x - start.x) / start.scale, y: (anchor.y - start.y) / start.scale };
    const next = zoomTo(start, 1, anchor, image, viewport);
    expect(next.scale).toBe(1);
    expect((anchor.x - next.x) / next.scale).toBeCloseTo(before.x);
    expect((anchor.y - next.y) / next.scale).toBeCloseTo(before.y);
  });

  it('begrenzt den Maßstab', () => {
    const start = fitted(image, viewport);
    expect(zoomTo(start, 1000, { x: 0, y: 0 }, image, viewport).scale).toBe(MAX_SCALE);
    expect(zoomTo(start, 0, { x: 0, y: 0 }, image, viewport).scale).toBe(MIN_SCALE);
  });
});

describe('clampPan und panBy', () => {
  const image = { width: 2000, height: 400 };

  it('zentriert in der Richtung, in der das Bild kleiner ist', () => {
    const t = clampPan({ scale: 1, x: 123, y: 0 }, image, viewport);
    expect(t.y).toBe(200);
    expect(t.x).toBe(0);
  });

  it('lässt keinen leeren Streifen neben einem großen Bild', () => {
    expect(panBy({ scale: 1, x: 0, y: 200 }, 300, 0, image, viewport).x).toBe(0);
    expect(panBy({ scale: 1, x: 0, y: 200 }, -5000, 0, image, viewport).x).toBe(-1000);
    expect(panBy({ scale: 1, x: 0, y: 200 }, -250, 0, image, viewport).x).toBe(-250);
  });
});

describe('toggleZoom', () => {
  it('geht vom eingepassten Bild auf 100 % und zurück', () => {
    const image = { width: 4000, height: 3000 };
    const fit = fitted(image, viewport);
    const full = toggleZoom(fit, { x: 500, y: 400 }, image, viewport);
    expect(full.scale).toBe(1);
    expect(toggleZoom(full, { x: 500, y: 400 }, image, viewport)).toEqual(fit);
  });

  it('verdoppelt kleine Bilder, die schon in voller Größe stehen', () => {
    const image = { width: 200, height: 100 };
    const fit = fitted(image, viewport);
    expect(toggleZoom(fit, { x: 500, y: 400 }, image, viewport).scale).toBe(2);
  });
});

describe('formatScale und wheelFactor', () => {
  it('schreibt Prozent', () => {
    expect(formatScale(0.374)).toBe('37 %');
    expect(formatScale(1)).toBe('100 %');
  });

  it('zoomt beim Rad nach oben heran und bremst große Sprünge', () => {
    expect(wheelFactor(-100, 0)).toBeGreaterThan(1);
    expect(wheelFactor(100, 0)).toBeLessThan(1);
    expect(wheelFactor(-100_000, 0)).toBeCloseTo(Math.exp(0.4));
    expect(wheelFactor(3, 1)).toBeCloseTo(wheelFactor(48, 0));
  });
});
