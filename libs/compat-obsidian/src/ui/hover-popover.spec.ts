// @vitest-environment jsdom
import { DEFAULT_WAIT_MS } from '@mycel/api-v2';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component } from '../api/component';
import { HoverPopover, PopoverState, type HoverParent } from './hover-popover';

describe('HoverPopover', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('belongs to its parent and unloads its children when hidden', () => {
    const parent: HoverParent = { hoverPopover: null };
    const targetEl = document.createElement('a');
    document.body.append(targetEl);
    const popover = new HoverPopover(parent, targetEl);
    expect(parent.hoverPopover).toBe(popover);
    expect(popover.hoverEl.classList.contains('hover-popover')).toBe(true);

    const child = new Component();
    const unloaded = vi.spyOn(child, 'onunload');
    popover.addChild(child);
    vi.advanceTimersByTime(DEFAULT_WAIT_MS);
    expect(popover.state).toBe(PopoverState.Shown);
    expect(popover.hoverEl.isConnected).toBe(true);

    popover.hide();
    expect(popover.state).toBe(PopoverState.Hidden);
    expect(parent.hoverPopover).toBeNull();
    expect(unloaded).toHaveBeenCalledOnce();
  });

  it('replaces an older popover of the same parent', () => {
    const parent: HoverParent = { hoverPopover: null };
    const first = new HoverPopover(parent, null, 0, { x: 10, y: 20 });
    const second = new HoverPopover(parent, null, 0, { x: 10, y: 20 });
    expect(first.state).toBe(PopoverState.Hidden);
    expect(parent.hoverPopover).toBe(second);
  });

  it('lets subclasses keep their own state, as Hover Editor does', () => {
    class OwnPopover extends HoverPopover {
      constructor(parent: HoverParent) {
        super(parent, null, 0, { x: 0, y: 0 });
        this.state = PopoverState.Showing;
      }
    }
    const popover = new OwnPopover({ hoverPopover: null });
    expect(popover.state).toBe(PopoverState.Showing);
    popover.state = PopoverState.Hiding;
    expect(popover.state).toBe(PopoverState.Hiding);
    expect(PopoverState[PopoverState.Hiding]).toBe('Hiding');
  });

  it('meldet Unterklassen Zeigen und Schließen', () => {
    const log: string[] = [];
    class Popover extends HoverPopover {
      override onShow(): void {
        log.push('zeigt');
      }
      override onHide(): void {
        log.push('zu');
      }
    }
    const targetEl = document.createElement('a');
    document.body.append(targetEl);
    const popover = new Popover({ hoverPopover: null }, targetEl);
    vi.advanceTimersByTime(DEFAULT_WAIT_MS);
    popover.hide();
    expect(log).toEqual(['zeigt', 'zu']);
  });

  it('verträgt Instanzen, deren Konstruktor nicht hier gelaufen ist', () => {
    // Hover Editor baut sein Fenster selbst und übernimmt nur den Prototyp.
    const popover = Object.create(HoverPopover.prototype) as HoverPopover;
    expect(popover.state).toBe(PopoverState.Hidden);
    popover.state = PopoverState.Shown;
    expect(popover.state).toBe(PopoverState.Shown);
    expect(() => popover.hide()).not.toThrow();
  });
});
