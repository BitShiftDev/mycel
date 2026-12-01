import { dropIndexAt, droppedOutside, dropZoneAt } from './tab-drag';

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

describe('dropZoneAt', () => {
  const area = rect(100, 100, 400, 200);

  it('splits at the edge that is closest and within a quarter', () => {
    expect(dropZoneAt(area, 110, 200)).toBe('left');
    expect(dropZoneAt(area, 490, 200)).toBe('right');
    expect(dropZoneAt(area, 300, 110)).toBe('top');
    expect(dropZoneAt(area, 300, 290)).toBe('bottom');
  });

  it('drops into the group in the middle and for empty areas', () => {
    expect(dropZoneAt(area, 300, 200)).toBe('center');
    expect(dropZoneAt(rect(0, 0, 0, 0), 0, 0)).toBe('center');
  });
});

describe('dropIndexAt', () => {
  const header = (left: number) => ({ getBoundingClientRect: () => rect(left, 0, 100, 30) });
  const headers = [header(0), header(100), header(200)] as unknown as Element[];

  it('inserts before the first tab whose middle lies right of the pointer', () => {
    expect(dropIndexAt(headers, 10)).toBe(0);
    expect(dropIndexAt(headers, 60)).toBe(1);
    expect(dropIndexAt(headers, 260)).toBe(3);
    expect(dropIndexAt([], 10)).toBe(0);
  });
});

describe('droppedOutside', () => {
  const view = { screenX: 100, screenY: 100, outerWidth: 800, outerHeight: 600 } as Window;
  const dragEnd = (screenX: number, screenY: number, dropEffect = 'none') =>
    ({ screenX, screenY, dataTransfer: { dropEffect } }) as unknown as DragEvent;

  it('detects a drop beside the window that nobody accepted', () => {
    expect(droppedOutside(dragEnd(50, 300), view)).toBe(true);
    expect(droppedOutside(dragEnd(400, 750), view)).toBe(true);
  });

  it('ignores drops inside the window, accepted drops and missing coordinates', () => {
    expect(droppedOutside(dragEnd(400, 300), view)).toBe(false);
    expect(droppedOutside(dragEnd(50, 300, 'move'), view)).toBe(false);
    expect(droppedOutside(dragEnd(0, 0), view)).toBe(false);
  });
});
