import { DisposableGroup, type Disposable } from '@mycel/api-v2';

/** Was sich mit Strg und Mausrad zoomen lässt, und wie viel ein Schritt dort ausmacht. */
const ZOOMABLE: readonly (readonly [selector: string, stepsPerE: number])[] = [
  ['.canvas-wrapper', 200],
  ['.pdf-viewer-container, .drawio-scroll', 300],
  ['.mycel-image-viewer-stage, .graph-canvas', 500],
];
/** Mehr nehmen Canvas und PDF je Ereignis nicht an. */
const MAX_STEP = 50;

/**
 * Zoom mit zwei Fingern. Die Ansichten kennen ihn schon vom Touchpad, wo der Browser ihn als Mausrad
 * mit Strg meldet; auf einem Touchscreen kommt stattdessen nur, wo die Finger sind.
 */
export function addPinchZoom(document: Document): Disposable {
  const listeners = new DisposableGroup();
  const pointers = new Set<number>();
  let pinch: { readonly target: Element; readonly steps: number; distance: number } | null = null;

  const listen = <K extends keyof DocumentEventMap>(
    type: K,
    listener: (event: DocumentEventMap[K]) => void,
  ) => {
    document.addEventListener(type, listener, { capture: true, passive: false });
    listeners.add(() => document.removeEventListener(type, listener, { capture: true }));
  };
  const distanceOf = ([a, b]: TouchList) =>
    a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
  const release = (event: PointerEvent) => void pointers.delete(event.pointerId);

  listen('pointerdown', (event) => {
    if (event.pointerType === 'touch') pointers.add(event.pointerId);
  });
  listen('pointerup', release);
  listen('pointercancel', (event) => {
    if (event.isTrusted) release(event);
  });
  listen('touchstart', (event) => {
    pinch = null;
    const { target, touches } = event;
    if (touches.length !== 2 || !(target instanceof Element)) return;
    const kind = ZOOMABLE.find(([selector]) => target.closest(selector));
    if (!kind) return;
    // Sonst rollt oder verschiebt ein Finger, während beide zoomen.
    event.preventDefault();
    for (const pointerId of pointers) {
      target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId }));
    }
    pinch = { target, steps: kind[1], distance: distanceOf(touches) };
  });
  listen('touchmove', (event) => {
    const [a, b] = event.touches;
    if (!pinch || !a || !b) return;
    event.preventDefault();
    const distance = distanceOf(event.touches);
    if (distance === 0 || pinch.distance === 0) return;
    const deltaY = Math.log(pinch.distance / distance) * pinch.steps;
    pinch.distance = distance;
    pinch.target.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        deltaY: Math.max(-MAX_STEP, Math.min(MAX_STEP, deltaY)),
        clientX: (a.clientX + b.clientX) / 2,
        clientY: (a.clientY + b.clientY) / 2,
      }),
    );
  });
  listen('touchend', () => (pinch = null));
  listen('touchcancel', () => (pinch = null));
  return listeners;
}
