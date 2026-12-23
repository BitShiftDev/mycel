export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface DragOptions {
  /** Zeiger bewegt; `true`, sobald daraus ein Ziehen geworden ist statt eines Klicks. */
  move(point: Point): boolean;
  /** Vorbei, auch wenn es nur ein Klick war; läuft vor `drop` und `cancel`. */
  end(): void;
  /** Losgelassen, nachdem gezogen wurde. */
  drop(): void;
  /** Abgebrochen, nachdem gezogen wurde. */
  cancel(): void;
  /** Rollt mit, wenn der Zeiger beim Ziehen an ihrem Rand steht. */
  readonly scrollers: readonly HTMLElement[];
  /** Gilt schon das Drücken als Ziehen, etwa bei Umschalt+Klick, steht hier dessen Stelle. */
  readonly start?: Point;
}

export interface Drag {
  cancel(): void;
}

/** So nah am Rand eines Rollbereichs beginnt er mitzurollen, und so weit je Bild. */
const SCROLL_MARGIN = 24;
const SCROLL_STEP = 8;

function scrollDelta(position: number, start: number, end: number): number {
  if (position < start + SCROLL_MARGIN) return -SCROLL_STEP;
  return position > end - SCROLL_MARGIN ? SCROLL_STEP : 0;
}

/** Rollt alle Bereiche, an deren Rand der Zeiger steht; `false`, wenn sich nichts bewegt hat. */
function scrollAtEdge(scrollers: readonly HTMLElement[], { x, y }: Point): boolean {
  let scrolled = false;
  for (const el of scrollers) {
    const { scrollLeft, scrollTop } = el;
    const rect = el.getBoundingClientRect();
    if (el.scrollWidth > el.clientWidth) el.scrollLeft += scrollDelta(x, rect.left, rect.right);
    if (el.scrollHeight > el.clientHeight) el.scrollTop += scrollDelta(y, rect.top, rect.bottom);
    scrolled ||= el.scrollLeft !== scrollLeft || el.scrollTop !== scrollTop;
  }
  return scrolled;
}

/**
 * Verfolgt den Zeiger vom Drücken bis zum Loslassen, auch außerhalb der Tabelle. Escape bricht ab.
 * Wurde gezogen, fällt der Klick danach weg: Er träfe, was gerade unter dem Zeiger liegt.
 */
export function trackDrag(window: Window, options: DragOptions): Drag {
  let active = false;
  let frame = 0;
  let last: Point = { x: 0, y: 0 };

  const roll = () => {
    frame = 0;
    if (!active || !scrollAtEdge(options.scrollers, last)) return;
    options.move(last);
    frame = window.requestAnimationFrame(roll);
  };
  const onMove = (event: PointerEvent) => {
    last = { x: event.clientX, y: event.clientY };
    active = options.move(last) || active;
    if (active && !frame) frame = window.requestAnimationFrame(roll);
  };
  const finish = (how: 'drop' | 'cancel') => {
    stop();
    options.end();
    if (active) options[how]();
    active = false;
  };
  const onUp = () => {
    if (active) skipNextClick(window);
    finish('drop');
  };
  const onCancel = () => finish('cancel');
  /** Abbruch, während die Maustaste noch gedrückt ist. */
  const abort = () => {
    if (active) {
      const onRelease = () => skipNextClick(window);
      window.addEventListener('pointerup', onRelease, { capture: true, once: true });
    }
    finish('cancel');
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !active) return;
    event.preventDefault();
    event.stopPropagation();
    abort();
  };
  const stop = () => {
    window.cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onCancel, true);
    window.removeEventListener('keydown', onKey, true);
  };
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onCancel, true);
  window.addEventListener('keydown', onKey, true);
  if (options.start) active = options.move(options.start);
  return { cancel: abort };
}

/** Der Klick folgt im selben Zug auf das Loslassen; danach zählen Klicks wieder. */
function skipNextClick(window: Window): void {
  const done = () => window.removeEventListener('click', onClick, true);
  const onClick = (event: MouseEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    done();
  };
  window.addEventListener('click', onClick, true);
  window.setTimeout(done);
}
