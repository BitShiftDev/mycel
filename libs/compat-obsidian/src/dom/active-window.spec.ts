// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { followActiveWindow } from './active-window';

type Globals = Window & { activeWindow?: Window; activeDocument?: Document };

describe('followActiveWindow', () => {
  it('stellt activeWindow und activeDocument auf das Fenster mit dem Fokus', () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const main = window as Globals;
    const popout = frame.contentWindow!;
    const stop = followActiveWindow(main, popout);
    popout.dispatchEvent(new (popout as unknown as typeof globalThis).Event('focus'));
    expect(main.activeWindow).toBe(popout);
    expect(main.activeDocument).toBe(popout.document);
    main.dispatchEvent(new Event('focus'));
    expect(main.activeWindow).toBe(main);

    popout.dispatchEvent(new (popout as unknown as typeof globalThis).Event('focus'));
    stop();
    expect(main.activeWindow).toBe(main);
    popout.dispatchEvent(new (popout as unknown as typeof globalThis).Event('focus'));
    expect(main.activeWindow).toBe(main);
    frame.remove();
  });
});
