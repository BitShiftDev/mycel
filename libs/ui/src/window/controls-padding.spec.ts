import { describe, expect, it } from 'vitest';
import { controlsPadding, platformFromUserAgent, rgbToHex } from './controls-padding';

const box = (left: number, right: number, top = 0) => ({ left, right, top, width: right - left });

describe('controlsPadding', () => {
  it('rückt die Leiste am rechten Rand um die Breite der Fensterknöpfe ein', () => {
    expect(controlsPadding(box(0, 1000), 1000, { start: 0, end: 138 })).toEqual({
      start: 0,
      end: 138,
    });
  });

  it('rückt eine Leiste ein, die nur teilweise unter den Knöpfen liegt', () => {
    // Rechte Seitenleiste 300 px breit, Knöpfe 138 px: Sie reicht bis zum Rand, der Abstand ist 138.
    expect(controlsPadding(box(700, 1000), 1000, { start: 0, end: 138 }).end).toBe(138);
    // Eine Leiste, die 50 px vor dem Rand endet, überlappt noch 88 px.
    expect(controlsPadding(box(500, 950), 1000, { start: 0, end: 138 }).end).toBe(88);
  });

  it('rückt nie weiter ein, als die Knöpfe breit sind, auch wenn die Leiste übersteht', () => {
    expect(controlsPadding(box(586, 1138), 900, { start: 0, end: 113 }).end).toBe(113);
    expect(controlsPadding(box(-40, 400), 1000, { start: 78, end: 0 }).start).toBe(78);
  });

  it('lässt Leisten unberührt, die die Knöpfe nicht erreichen', () => {
    expect(controlsPadding(box(0, 600), 1000, { start: 0, end: 138 })).toEqual({
      start: 0,
      end: 0,
    });
  });

  it('rückt am linken Rand für die Ampelknöpfe ein', () => {
    expect(controlsPadding(box(0, 400), 1000, { start: 78, end: 0 }).start).toBe(78);
    // Die Seitenleiste neben der 44 px breiten Ribbon-Leiste braucht nur den Rest.
    expect(controlsPadding(box(44, 400), 1000, { start: 78, end: 0 }).start).toBe(34);
    expect(controlsPadding(box(100, 400), 1000, { start: 78, end: 0 }).start).toBe(0);
  });

  it('ignoriert Leisten unterhalb des Fensterrands und ausgeblendete', () => {
    expect(controlsPadding(box(0, 1000, 300), 1000, { start: 78, end: 138 })).toEqual({
      start: 0,
      end: 0,
    });
    expect(controlsPadding(box(0, 0), 1000, { start: 78, end: 138 })).toEqual({
      start: 0,
      end: 0,
    });
  });

  it('toleriert Rundungen am Fensterrand', () => {
    expect(controlsPadding(box(0, 999.6, 1), 1000, { start: 0, end: 138 }).end).toBe(138);
    // Bruchteile eines Pixels verschieben den Abstand nicht um einen ganzen.
    expect(controlsPadding(box(0, 1000.4), 1000, { start: 0, end: 72 }).end).toBe(72);
  });
});

describe('platformFromUserAgent', () => {
  it('erkennt die drei Systeme', () => {
    expect(platformFromUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('macos');
    expect(platformFromUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows');
    expect(platformFromUserAgent('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux');
  });
});

describe('rgbToHex', () => {
  it('schreibt zweistellige Kanäle und begrenzt auf 0 bis 255', () => {
    expect(rgbToHex(241, 239, 233)).toBe('#f1efe9');
    expect(rgbToHex(0, 5, 300)).toBe('#0005ff');
  });
});
