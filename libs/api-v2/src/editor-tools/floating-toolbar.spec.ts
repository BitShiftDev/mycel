import { describe, expect, it } from 'vitest';
import { placeToolbar } from './floating-toolbar';

const VISIBLE = { left: 100, right: 700, top: 50, bottom: 450 };
const SIZE = { width: 300, height: 40 };
const place = (left: number, top: number, bottom: number) =>
  placeToolbar({ left, right: left + 20, top, bottom }, VISIBLE, SIZE, 8);

describe('placeToolbar', () => {
  it('steht über der Auswahl, am Anfang der Notiz darunter', () => {
    expect(place(200, 200, 220)).toEqual({ left: 200, top: 154 });
    expect(place(200, 60, 80)).toEqual({ left: 200, top: 86 });
  });

  it('bleibt bei einer Auswahl über die ganze Höhe oben in der Notiz', () => {
    expect(place(200, -Infinity, Infinity)).toEqual({ left: 200, top: 56 });
    expect(place(200, 60, 440)).toEqual({ left: 200, top: 56 });
  });

  it('ragt seitlich nicht über die Notiz hinaus', () => {
    expect(place(690, 200, 220)?.left).toBe(392);
    expect(place(90, 200, 220)?.left).toBe(108);
  });

  it('verschwindet mit der Auswahl aus dem Bild', () => {
    expect(place(200, 10, 40)).toBeNull();
    expect(place(200, 460, 480)).toBeNull();
  });
});
