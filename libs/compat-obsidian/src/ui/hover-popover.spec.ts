// @vitest-environment jsdom
import { DEFAULT_WAIT_MS } from '@mycel/api-v2';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component } from '../api/component';
import { HoverPopover, type HoverParent } from './hover-popover';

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
    expect(popover.state).toBe('shown');
    expect(popover.hoverEl.isConnected).toBe(true);

    popover.hide();
    expect(popover.state).toBe('hidden');
    expect(parent.hoverPopover).toBeNull();
    expect(unloaded).toHaveBeenCalledOnce();
  });

  it('replaces an older popover of the same parent', () => {
    const parent: HoverParent = { hoverPopover: null };
    const first = new HoverPopover(parent, null, 0, { x: 10, y: 20 });
    const second = new HoverPopover(parent, null, 0, { x: 10, y: 20 });
    expect(first.state).toBe('hidden');
    expect(parent.hoverPopover).toBe(second);
  });
});
