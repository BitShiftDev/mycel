import { describe, expect, it } from 'vitest';
import { parseTitleBarColors } from './window-chrome';

describe('parseTitleBarColors', () => {
  it('nimmt zwei sechsstellige Hex-Farben an', () => {
    expect(parseTitleBarColors({ color: '#1a1b1c', symbolColor: '#FFFFFF' })).toEqual({
      color: '#1a1b1c',
      symbolColor: '#FFFFFF',
    });
  });

  it('weist andere Schreibweisen und Typen ab', () => {
    expect(parseTitleBarColors(null)).toBeNull();
    expect(parseTitleBarColors('#000000')).toBeNull();
    expect(parseTitleBarColors({ color: '#000000' })).toBeNull();
    expect(parseTitleBarColors({ color: 'rgb(0, 0, 0)', symbolColor: '#ffffff' })).toBeNull();
    expect(parseTitleBarColors({ color: '#000', symbolColor: '#ffffff' })).toBeNull();
    expect(parseTitleBarColors({ color: '#000000', symbolColor: 12 })).toBeNull();
  });
});
