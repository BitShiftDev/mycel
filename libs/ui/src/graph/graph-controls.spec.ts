import { colorToHex, hexToRgb, nextGroupColor, RESETTABLE_KEYS } from './graph-controls';

describe('Graph-Steuerung', () => {
  it('wandelt Gruppenfarben für das Farbfeld hin und zurück', () => {
    expect(colorToHex({ rgb: 0x0a0b0c, a: 1 })).toBe('#0a0b0c');
    expect(hexToRgb('#0A0B0C')).toBe(0x0a0b0c);
    expect(hexToRgb('blau')).toBeNull();
  });

  it('gibt neuen Gruppen unterschiedliche, gültige Farben', () => {
    const colors = [0, 1, 2, 3].map((i) => nextGroupColor(i).rgb);
    expect(new Set(colors).size).toBe(4);
    for (const rgb of colors) {
      expect(rgb).toBeGreaterThanOrEqual(0);
      expect(rgb).toBeLessThanOrEqual(0xffffff);
    }
  });

  it('setzt nur Darstellung und Kräfte zurück, nicht Filter und Gruppen', () => {
    expect(RESETTABLE_KEYS).toContain('repelStrength');
    expect(RESETTABLE_KEYS).toContain('showArrow');
    expect(RESETTABLE_KEYS).not.toContain('search');
    expect(RESETTABLE_KEYS).not.toContain('showTags');
  });
});
