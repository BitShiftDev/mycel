// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createObsidianModule } from '../obsidian-module';
import { installDomExtensions, notifyWindowMigrated } from './dom-extensions';

/** Zugriff auf die installierten Helfer ohne die globalen Typen aus `obsidian.d.ts`. */
type Extended = Record<string, (...args: never[]) => unknown> & HTMLElement;
const ext = (node: Node) => node as unknown as Extended;
const call = (target: object, name: string, ...args: unknown[]) =>
  (target as Record<string, (...a: unknown[]) => unknown>)[name]!(...args);

beforeAll(() => installDomExtensions(window));

describe('installDomExtensions', () => {
  it('creates nested elements with createDiv/createEl', () => {
    const root = document.createElement('div');
    const child = call(root, 'createDiv', { cls: 'a b', text: 'Hallo' }) as HTMLElement;
    const link = call(child, 'createEl', 'a', {
      href: 'https://example.org',
      attr: { 'data-x': 1, hidden: null },
      prepend: true,
    }) as HTMLAnchorElement;

    expect(root.innerHTML).toBe(
      '<div class="a b"><a href="https://example.org" data-x="1"></a>Hallo</div>',
    );
    expect(link.parentElement).toBe(child);
  });

  it('accepts a class string as shorthand and runs the callback', () => {
    const root = document.createElement('div');
    const callback = vi.fn();
    const span = call(root, 'createSpan', 'tag', callback) as HTMLSpanElement;
    expect(span.className).toBe('tag');
    expect(callback).toHaveBeenCalledWith(span);
  });

  it('provides class, text and visibility helpers', () => {
    const el = ext(document.createElement('div'));
    document.body.append(el);
    call(el, 'addClass', 'x', 'y');
    call(el, 'toggleClass', ['y', 'z'], false);
    call(el, 'setText', 'Text');
    call(el, 'hide');

    expect(el.className).toBe('x');
    expect(call(el, 'hasClass', 'x')).toBe(true);
    expect(call(el, 'getText')).toBe('Text');
    expect(call(el, 'isShown')).toBe(false);

    call(el, 'show');
    expect(call(el, 'isShown')).toBe(true);
    call(el, 'empty');
    expect(el.childNodes).toHaveLength(0);
    el.remove();
  });

  it('delegates events with on/off', () => {
    const root = ext(document.createElement('div'));
    root.innerHTML = '<button class="go"><span>x</span></button><i></i>';
    const listener = vi.fn();
    call(root, 'on', 'click', '.go', listener);

    root.querySelector('span')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    root.querySelector('i')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]![1]).toBe(root.querySelector('.go'));

    call(root, 'off', 'click', '.go', listener);
    root.querySelector('span')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('extends arrays without making the helpers enumerable', () => {
    const list = [1, 2, 3, 2];
    expect(call(list, 'first')).toBe(1);
    expect(call(list, 'last')).toBe(2);
    expect(call(list, 'contains', 3)).toBe(true);
    call(list, 'remove', 2);
    expect(list).toEqual([1, 3]);

    const keys: string[] = [];
    for (const key in list) keys.push(key);
    expect(keys).toEqual(['0', '1']);
  });

  it('provides activeDocument, sleep and string helpers', async () => {
    const globals = window as unknown as Record<string, unknown>;
    expect(globals['activeDocument']).toBe(document);
    expect(globals['activeWindow']).toBe(window);
    await expect(call(window, 'sleep', 1)).resolves.toBeUndefined();
    expect(call(Object('{0} von {1}') as object, 'format', 'a', 'b')).toBe('a von b');
    expect(call(Math, 'clamp', 5, 0, 3)).toBe(3);
  });

  it('provides moment globally as the same instance as the obsidian module', () => {
    const globals = window as unknown as Record<string, unknown>;
    const module = createObsidianModule() as { moment: (input: string) => { year(): number } };
    expect(globals['moment']).toBe(module.moment);
    expect(module.moment('2026-12-03').year()).toBe(2026);
  });

  it('tells elements when their view moved to another window', () => {
    const viewEl = document.body.appendChild(document.createElement('div'));
    const inner = viewEl.appendChild(document.createElement('span'));
    const outside = document.body.appendChild(document.createElement('span'));
    const moved = vi.fn();
    const untouched = vi.fn();
    const off = call(inner, 'onWindowMigrated', moved) as () => void;
    call(outside, 'onWindowMigrated', untouched);

    notifyWindowMigrated(viewEl, window);
    expect(moved).toHaveBeenCalledWith(window);
    expect(untouched).not.toHaveBeenCalled();

    off();
    notifyWindowMigrated(viewEl, window);
    expect(moved).toHaveBeenCalledOnce();
  });

  it('keeps existing implementations untouched', () => {
    const original = Array.prototype.includes;
    installDomExtensions(window);
    expect(Array.prototype.includes).toBe(original);
  });
});
