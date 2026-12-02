import { describe, expect, it } from 'vitest';
import { hexToHsl, hslToHex } from './accent-color';

describe('hexToHsl', () => {
  it('converts colors into hue, saturation and lightness', () => {
    expect(hexToHsl('#ff0000')).toEqual({ h: 0, s: 100, l: 50 });
    expect(hexToHsl('#00FF00')).toEqual({ h: 120, s: 100, l: 50 });
    expect(hexToHsl('#7852ee')).toEqual({ h: 255, s: 82, l: 63 });
    expect(hexToHsl('#808080')).toEqual({ h: 0, s: 0, l: 50 });
  });

  it('rejects anything but #rrggbb', () => {
    expect(hexToHsl('#fff')).toBeNull();
    expect(hexToHsl('rot')).toBeNull();
  });
});

describe('hslToHex', () => {
  it('is the inverse of hexToHsl up to rounding', () => {
    for (const hex of ['#ff0000', '#2c5ca6', '#808080', '#000000', '#ffffff']) {
      const back = hslToHex(hexToHsl(hex)!);
      const diff = [1, 3, 5].map((i) =>
        Math.abs(parseInt(back.slice(i, i + 2), 16) - parseInt(hex.slice(i, i + 2), 16)),
      );
      expect(Math.max(...diff)).toBeLessThanOrEqual(3);
    }
    expect(hslToHex({ h: 36, s: 45, l: 33 })).toMatch(/^#[0-9a-f]{6}$/);
  });
});
