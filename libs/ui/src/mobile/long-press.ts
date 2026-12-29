import { DisposableGroup, type Disposable } from '@mycel/api-v2';

const LONG_PRESS_MS = 500;
/** So weit darf der Finger wandern, ohne dass es als Scrollen gilt. */
const MOVE_TOLERANCE_PX = 10;
const EDITABLE = 'input, textarea, [contenteditable="true"]';

/**
 * Langes Drücken statt Rechtsklick: Alles, was auf `contextmenu` hört, geht damit auch auf dem
 * Handy, bei Plugins ebenso. Android schickt das Ereignis nur manchmal selbst; auf Elementen, die
 * sich ziehen lassen, beginnt es stattdessen zu ziehen. Ziehen mit dem Finger gibt es deshalb nicht.
 *
 * In Textfeldern bleibt langes Drücken bei Android: Es markiert ein Wort und bietet Kopieren an.
 */
export function addLongPress(document: Document): Disposable {
  const view = document.defaultView;
  const listeners = new DisposableGroup();
  if (!view) return listeners;

  let press: { readonly target: Element; readonly x: number; readonly y: number } | null = null;
  let timer = 0;
  let isTouch = false;
  /** Der Finger hat schon etwas bewirkt: Sein Loslassen ist kein Klick mehr. */
  let isDone = false;

  const cancel = () => {
    view.clearTimeout(timer);
    press = null;
  };
  const listen = <K extends keyof DocumentEventMap>(
    type: K,
    listener: (event: DocumentEventMap[K]) => void,
  ) => {
    document.addEventListener(type, listener, true);
    listeners.add(() => document.removeEventListener(type, listener, true));
  };
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  listen('pointerdown', (event) => {
    cancel();
    isTouch = event.pointerType === 'touch';
    const target = event.target;
    // Neben ein offenes Menü getippt: Es geht zu, mehr nicht.
    const menu = document.querySelector('body > .menu');
    isDone = menu !== null && target instanceof Element && !target.closest('.menu');
    if (!isTouch || !event.isPrimary || !(target instanceof Element)) return;
    if (target.closest(EDITABLE)) return;
    press = { target, x: event.clientX, y: event.clientY };
    timer = view.setTimeout(() => {
      if (!press?.target.isConnected) return cancel();
      const { x, y } = press;
      const menu = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 2,
        clientX: x,
        clientY: y,
      });
      isDone = !press.target.dispatchEvent(menu);
      cancel();
    }, LONG_PRESS_MS);
  });
  listen('pointermove', (event) => {
    if (!press || !event.isPrimary) return;
    const distance = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    if (distance > MOVE_TOLERANCE_PX) cancel();
  });
  listen('pointerup', cancel);
  listen('pointercancel', cancel);
  listen('scroll', cancel);
  listen('contextmenu', (event) => {
    if (!event.isTrusted || !isTouch) return;
    if (isDone) return swallow(event);
    cancel();
    if (event.target instanceof Element && event.target.closest(EDITABLE)) {
      event.stopImmediatePropagation();
      return;
    }
    // Danach, wenn alle Zuhörer dran waren: Hat einer ein Menü geöffnet, folgt kein Klick mehr.
    view.setTimeout(() => (isDone = event.defaultPrevented));
  });
  listen('click', (event) => {
    if (!isDone) return;
    isDone = false;
    swallow(event);
  });
  listen('dragstart', (event) => {
    if (isTouch) swallow(event);
  });
  listeners.add(cancel);
  return listeners;
}
