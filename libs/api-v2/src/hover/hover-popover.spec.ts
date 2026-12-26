// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HoverLinks, watchInternalLinkHover, type HoverParent } from './hover-links';
import { DEFAULT_WAIT_MS, HIDE_DELAY_MS, HoverPopover, placePopover } from './hover-popover';

function target(): HTMLElement {
  const el = document.createElement('a');
  document.body.append(el);
  return el;
}

function fire(el: Element, type: string): void {
  el.dispatchEvent(
    new MouseEvent(type, { bubbles: type !== 'mouseenter' && type !== 'mouseleave' }),
  );
}

describe('placePopover', () => {
  const viewport = { width: 800, height: 600 };
  const size = { width: 200, height: 100 };

  it('setzt das Popover unter den Anker', () => {
    const anchor = { left: 50, right: 90, top: 100, bottom: 120 };
    expect(placePopover(anchor, size, viewport)).toEqual({ left: 50, top: 128 });
  });

  it('weicht nach oben aus, wenn unten der Platz fehlt', () => {
    const anchor = { left: 50, right: 90, top: 540, bottom: 560 };
    expect(placePopover(anchor, size, viewport)).toEqual({ left: 50, top: 432 });
  });

  it('bleibt am rechten Rand im Fenster', () => {
    const anchor = { left: 700, right: 760, top: 10, bottom: 30 };
    expect(placePopover(anchor, size, viewport).left).toBe(592);
  });
});

describe('HoverPopover', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('erscheint nach der Wartezeit und gehört dem Elternteil', () => {
    const parent: HoverParent = { hoverPopover: null };
    const popover = new HoverPopover(parent, target());
    expect(parent.hoverPopover).toBe(popover);
    expect(popover.state).toBe('waiting');
    vi.advanceTimersByTime(DEFAULT_WAIT_MS);
    expect(popover.state).toBe('shown');
    expect(popover.hoverEl.isConnected).toBe(true);
    expect(popover.hoverEl.className).toBe('popover hover-popover');
  });

  it('erscheint nicht, wenn die Maus vorher geht', () => {
    const parent: HoverParent = { hoverPopover: null };
    const el = target();
    const popover = new HoverPopover(parent, el);
    fire(el, 'mouseleave');
    vi.advanceTimersByTime(DEFAULT_WAIT_MS);
    expect(popover.state).toBe('hidden');
    expect(parent.hoverPopover).toBeNull();
  });

  it('erscheint nicht und schließt, wenn das Element aus der Seite verschwindet', () => {
    const parent: HoverParent = { hoverPopover: null };
    const early = target();
    const waiting = new HoverPopover(parent, early);
    early.remove();
    vi.advanceTimersByTime(DEFAULT_WAIT_MS);
    expect(waiting.state).toBe('hidden');

    const el = target();
    const popover = new HoverPopover(parent, el, { waitTime: 0 });
    vi.advanceTimersByTime(0);
    expect(popover.state).toBe('shown');
    el.remove();
    fire(document.body, 'mousemove');
    vi.advanceTimersByTime(HIDE_DELAY_MS);
    expect(popover.state).toBe('hidden');
  });

  it('bleibt offen auf dem Weg ins Popover und schließt danach', () => {
    const parent: HoverParent = { hoverPopover: null };
    const el = target();
    const popover = new HoverPopover(parent, el, { waitTime: 0 });
    const hidden = vi.fn();
    popover.onHide(hidden);
    vi.advanceTimersByTime(0);
    fire(el, 'mouseleave');
    fire(popover.hoverEl, 'mouseenter');
    vi.advanceTimersByTime(HIDE_DELAY_MS);
    expect(popover.state).toBe('shown');
    fire(popover.hoverEl, 'mouseleave');
    vi.advanceTimersByTime(HIDE_DELAY_MS);
    expect(popover.state).toBe('hidden');
    expect(popover.hoverEl.isConnected).toBe(false);
    expect(hidden).toHaveBeenCalledOnce();
  });

  it('ersetzt ein älteres Popover desselben Elternteils', () => {
    const parent: HoverParent = { hoverPopover: null };
    const first = new HoverPopover(parent, target());
    const second = new HoverPopover(parent, target());
    expect(first.state).toBe('hidden');
    expect(parent.hoverPopover).toBe(second);
  });

  it('hält ein verschachteltes Popover das äußere offen und schließt es mit', () => {
    const parent: HoverParent = { hoverPopover: null };
    const el = target();
    const outer = new HoverPopover(parent, el, { waitTime: 0 });
    vi.advanceTimersByTime(0);
    const link = document.createElement('a');
    outer.hoverEl.append(link);
    const inner = new HoverPopover(outer, link, { waitTime: 0 });
    vi.advanceTimersByTime(0);
    fire(el, 'mouseleave');
    fire(link, 'mouseleave');
    fire(inner.hoverEl, 'mouseenter');
    vi.advanceTimersByTime(HIDE_DELAY_MS);
    expect(outer.state).toBe('shown');
    fire(inner.hoverEl, 'mouseleave');
    vi.advanceTimersByTime(HIDE_DELAY_MS * 2);
    expect(inner.state).toBe('hidden');
    expect(outer.state).toBe('hidden');
  });

  it('schließt bei einem Klick außerhalb', () => {
    const popover = new HoverPopover({ hoverPopover: null }, target(), { waitTime: 0 });
    vi.advanceTimersByTime(0);
    popover.hoverEl.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(popover.state).toBe('shown');
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(popover.state).toBe('hidden');
  });
});

describe('HoverLinks', () => {
  it('meldet Hover über internen Links einmal je Link', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<a class="internal-link" data-href="Ziel#Teil"><span>Text</span></a><a class="external-link">x</a>';
    const seen: string[] = [];
    const stop = watchInternalLinkHover(root, (_event, _el, linktext) => seen.push(linktext));
    const link = root.querySelector('a.internal-link')!;
    const span = root.querySelector('span')!;
    span.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    span.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: link }));
    root
      .querySelector('.external-link')!
      .dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    stop();
    span.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(seen).toEqual(['Ziel#Teil']);
  });

  it('verwaltet Quellen und verteilt Ereignisse', () => {
    const links = new HoverLinks();
    const registration = links.registerSource('preview', {
      display: 'Leseansicht',
      defaultMod: false,
    });
    expect(links.getSource('preview')?.display).toBe('Leseansicht');
    const listener = vi.fn();
    links.on(listener);
    const event = {
      event: new MouseEvent('mouseover'),
      source: 'preview',
      hoverParent: { hoverPopover: null },
      targetEl: null,
      linktext: 'Ziel',
    };
    links.trigger(event);
    expect(listener).toHaveBeenCalledWith(event);
    registration.dispose();
    expect(links.getSource('preview')).toBeNull();
  });
});
