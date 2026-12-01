import { resizeNeighbours } from './split-resize';

describe('resizeNeighbours', () => {
  it('moves space between the two neighbours of the handle only', () => {
    expect(resizeNeighbours([300, 300, 200], 0, 50)).toEqual([350, 250, 200]);
    expect(resizeNeighbours([300, 300, 200], 1, -100)).toEqual([300, 200, 300]);
  });

  it('keeps a minimum size on both sides', () => {
    expect(resizeNeighbours([300, 300], 0, 1000)).toEqual([520, 80]);
    expect(resizeNeighbours([300, 300], 0, -1000)).toEqual([80, 520]);
    // Zu wenig Platz für beide Mindestgrößen: Mitte.
    expect(resizeNeighbours([60, 60], 0, 50)).toEqual([60, 60]);
  });

  it('leaves the sizes alone for a handle without two neighbours', () => {
    expect(resizeNeighbours([300], 0, 50)).toEqual([300]);
  });
});
