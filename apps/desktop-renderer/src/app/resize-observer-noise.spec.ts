import { ignoreResizeObserverNoise } from './resize-observer-noise';

function dispatch(message: string): { prevented: boolean; reached: number } {
  const target = new EventTarget();
  ignoreResizeObserverNoise(target);
  let reached = 0;
  target.addEventListener('error', () => reached++);
  const event = Object.assign(new Event('error', { cancelable: true }), { message });
  target.dispatchEvent(event);
  return { prevented: event.defaultPrevented, reached };
}

describe('ignoreResizeObserverNoise', () => {
  it('schluckt die Meldung eines verschobenen ResizeObserver', () => {
    expect(dispatch('ResizeObserver loop completed with undelivered notifications.')).toEqual({
      prevented: true,
      reached: 0,
    });
  });

  it('lässt echte Fehler durch', () => {
    expect(dispatch('Uncaught TypeError: x is not a function')).toEqual({
      prevented: false,
      reached: 1,
    });
  });
});
