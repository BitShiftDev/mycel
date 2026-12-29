import { addLongPress } from './long-press';
import { addPinchZoom } from './pinch-zoom';

function element(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

function press(target: Element, type: string, at: Partial<PointerEventInit> = {}): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      isPrimary: true,
      pointerType: 'touch',
      clientX: 10,
      clientY: 10,
      ...at,
    }),
  );
}

describe('addLongPress', () => {
  let stop: { dispose(): void };

  beforeEach(() => {
    vi.useFakeTimers();
    stop = addLongPress(document);
  });

  afterEach(() => {
    stop.dispose();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  function count(target: Element, isHandled = true) {
    const seen = { menus: 0, clicks: 0 };
    target.addEventListener('contextmenu', (event) => {
      seen.menus++;
      if (isHandled) event.preventDefault();
    });
    target.addEventListener('click', () => seen.clicks++);
    return seen;
  }

  it('öffnet das Kontextmenü und macht aus dem Loslassen keinen Klick', () => {
    const row = element('<button>Notiz</button>');
    const seen = count(row);
    press(row, 'pointerdown');
    vi.advanceTimersByTime(600);
    press(row, 'pointerup');
    row.click();
    expect(seen).toEqual({ menus: 1, clicks: 0 });
    row.click();
    expect(seen.clicks).toBe(1);
  });

  it('klickt wie sonst, wenn niemand ein Menü hat', () => {
    const row = element('<button>Notiz</button>');
    const seen = count(row, false);
    press(row, 'pointerdown');
    vi.advanceTimersByTime(600);
    press(row, 'pointerup');
    row.click();
    expect(seen).toEqual({ menus: 1, clicks: 1 });
  });

  it.each([
    ['nach kurzem Tippen', '<button>x</button>', () => undefined],
    [
      'beim Scrollen',
      '<button>x</button>',
      (el: Element) => press(el, 'pointermove', { clientY: 40 }),
    ],
    ['in Textfeldern', '<textarea></textarea>', () => vi.advanceTimersByTime(600)],
  ])('öffnet %s keins', (_name, html, act) => {
    const el = element(html);
    const seen = count(el);
    press(el, 'pointerdown');
    act(el);
    vi.advanceTimersByTime(100);
    press(el, 'pointerup');
    vi.advanceTimersByTime(1000);
    expect(seen.menus).toBe(0);
  });
});

it('addPinchZoom macht aus zwei Fingern Strg und Mausrad', () => {
  const stop = addPinchZoom(document);
  const canvas = element('<div class="canvas-wrapper"><p>Karte</p></div>');
  const card = canvas.firstElementChild!;
  const wheels: WheelEvent[] = [];
  let cancelled = 0;
  canvas.addEventListener('wheel', (event) => wheels.push(event));
  canvas.addEventListener('pointercancel', () => cancelled++);
  const touch = (type: string, ...xs: number[]) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const touches = xs.map((clientX) => ({ clientX, clientY: 0 }));
    card.dispatchEvent(Object.assign(event, { touches }));
    return event;
  };

  press(card, 'pointerdown', { pointerId: 1 });
  expect(touch('touchstart', 0).defaultPrevented).toBe(false);
  touch('touchmove', 50);
  press(card, 'pointerdown', { pointerId: 2, isPrimary: false });
  touch('touchstart', 0, 100);
  expect(cancelled).toBe(2);
  touch('touchmove', 0, 110);
  touch('touchmove', 0, 100);
  touch('touchend', 0);
  touch('touchmove', 0, 200);

  expect(wheels).toHaveLength(2);
  expect(wheels[0]).toMatchObject({ ctrlKey: true, clientX: 55 });
  expect(wheels[0]!.deltaY).toBeLessThan(0);
  expect(wheels[1]!.deltaY).toBeCloseTo(-wheels[0]!.deltaY);
  stop.dispose();
  document.body.replaceChildren();
});
