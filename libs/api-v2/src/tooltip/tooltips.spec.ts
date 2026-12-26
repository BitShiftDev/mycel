// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandRegistry } from '../commands/command-registry';
import {
  TOOLTIP_DELAY,
  TOOLTIP_FOCUS_DELAY,
  TOOLTIP_GRACE,
  Tooltips,
  type TooltipsOptions,
} from './tooltips';

function button(label: string, attributes: Record<string, string> = {}): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', label);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  document.body.append(el);
  return el;
}

function hover(el: Element): void {
  el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
}

function tooltip(): HTMLElement | null {
  return document.body.querySelector<HTMLElement>(':scope > .tooltip');
}

let tooltips: Tooltips;
let detach: () => void;

function setup(options: TooltipsOptions = {}): void {
  tooltips = new Tooltips({ isMac: false, ...options });
  const handle = tooltips.attach(document);
  detach = () => handle.dispose();
}

beforeEach(() => {
  vi.useFakeTimers();
  setup();
});

afterEach(() => {
  detach();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('Tooltips', () => {
  it('zeigt den aria-label nach der Verzögerung', () => {
    const el = button('Neue Notiz');
    hover(el);
    expect(tooltip()).toBeNull();
    vi.advanceTimersByTime(TOOLTIP_DELAY - 1);
    expect(tooltip()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(tooltip()?.textContent).toBe('Neue Notiz');
    expect(tooltip()?.getAttribute('role')).toBe('tooltip');
    expect(tooltip()?.querySelector('.tooltip-arrow')).not.toBeNull();
  });

  it('nimmt Position, Verzögerung und Klassen aus den data-Attributen', () => {
    const el = button('Rechts', {
      'data-tooltip-position': 'right',
      'data-tooltip-delay': '0',
      'data-tooltip-classes': 'mod-warning eigene',
    });
    hover(el);
    const tip = tooltip();
    expect(tip?.classList.contains('mod-right')).toBe(true);
    expect(tip?.classList.contains('mod-warning')).toBe(true);
    expect(tip?.classList.contains('eigene')).toBe(true);
  });

  it('steht unten, wenn keine Position angegeben ist', () => {
    hover(button('Unten'));
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    expect(tooltip()?.classList.contains('mod-bottom')).toBe(true);
  });

  it('findet das Element mit aria-label über Kinder', () => {
    const el = button('Außen');
    const icon = document.createElement('span');
    el.append(icon);
    hover(icon);
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    expect(tooltip()?.textContent).toBe('Außen');
    // Wechsel zwischen Kindern desselben Elements lässt ihn stehen.
    hover(el);
    expect(tooltip()).not.toBeNull();
  });

  it('nennt das Kürzel des Befehls', () => {
    const commands = new CommandRegistry();
    commands.register({
      id: 'graph:open',
      name: 'Graph öffnen',
      hotkeys: [{ modifiers: ['Mod'], key: 'G' }],
      run: () => undefined,
    });
    detach();
    setup({ commands });
    hover(
      button('Graph öffnen', { 'data-tooltip-command': 'graph:open', 'data-tooltip-delay': '0' }),
    );
    expect(tooltip()?.querySelector('.tooltip-hotkey')?.textContent).toBe('Strg+G');
  });

  it('zeigt nichts für Container mit Label, aber für ausdrücklich angeforderte', () => {
    const region = document.createElement('div');
    region.setAttribute('role', 'tree');
    region.setAttribute('aria-label', 'Dateibaum');
    const row = document.createElement('div');
    region.append(row);
    document.body.append(region);
    hover(row);
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    expect(tooltip()).toBeNull();

    region.setAttribute('data-tooltip-position', 'top');
    hover(document.body);
    hover(row);
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    expect(tooltip()?.textContent).toBe('Dateibaum');
  });

  it('zeigt nichts, wo Plugins --no-tooltip setzen', () => {
    const el = button('Nachricht');
    el.style.setProperty('--no-tooltip', 'true');
    hover(el);
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    expect(tooltip()).toBeNull();
  });

  it('ignoriert leere Labels', () => {
    hover(button('  '));
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    expect(tooltip()).toBeNull();
  });

  it('verschwindet beim Verlassen, bei Klick, Scrollen und Escape', () => {
    const el = button('Eins');
    const show = () => {
      hover(el);
      vi.advanceTimersByTime(TOOLTIP_DELAY);
      expect(tooltip()).not.toBeNull();
    };

    show();
    hover(document.body);
    expect(tooltip()).toBeNull();

    show();
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(tooltip()).toBeNull();
    // Nach dem Klick kommt er am selben Element nicht wieder, bis die Maus es verlassen hat.
    hover(el);
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    expect(tooltip()).toBeNull();
    hover(document.body);
    show();

    document.dispatchEvent(new Event('scroll'));
    expect(tooltip()).toBeNull();
    hover(document.body);

    show();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tooltip()).toBeNull();
  });

  it('bricht einen ausstehenden Tooltip ab, wenn die Maus das Element verlässt', () => {
    const el = button('Eins');
    hover(el);
    vi.advanceTimersByTime(TOOLTIP_DELAY - 10);
    hover(document.body);
    vi.advanceTimersByTime(100);
    expect(tooltip()).toBeNull();
  });

  it('zeigt den nächsten Tooltip kurz nach einem anderen sofort', () => {
    const first = button('Eins');
    const second = button('Zwei');
    hover(first);
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    hover(second);
    expect(tooltip()?.textContent).toBe('Zwei');

    hover(document.body);
    vi.advanceTimersByTime(TOOLTIP_GRACE + 1);
    hover(first);
    expect(tooltip()).toBeNull();
  });

  it('geht mit dem Element, wenn es aus dem Dokument verschwindet', async () => {
    const el = button('Weg');
    hover(el);
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    el.remove();
    await vi.advanceTimersByTimeAsync(0);
    expect(tooltip()).toBeNull();
  });

  it('zeigt bei Tastaturfokus, aber nicht für Eingabefelder', () => {
    const el = button('Fokus');
    el.tabIndex = 0;
    el.matches = ((selector: string) =>
      selector === ':focus-visible'
        ? true
        : Element.prototype.matches.call(el, selector)) as typeof el.matches;
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    vi.advanceTimersByTime(TOOLTIP_FOCUS_DELAY);
    expect(tooltip()?.textContent).toBe('Fokus');
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(tooltip()).toBeNull();

    const input = document.createElement('input');
    input.setAttribute('aria-label', 'Suche');
    document.body.append(input);
    input.matches = ((selector: string) =>
      selector === ':focus-visible'
        ? true
        : Element.prototype.matches.call(input, selector)) as typeof input.matches;
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    expect(tooltip()).toBeNull();
  });

  it('zeigt einen Tooltip von Hand sofort, auch ohne aria-label', () => {
    const el = document.createElement('span');
    const inner = el.appendChild(document.createElement('b'));
    document.body.append(el);
    const content = document.createDocumentFragment();
    content.append(
      'Formatiert ',
      Object.assign(document.createElement('em'), { textContent: 'hier' }),
    );
    tooltips.display(el, content, { placement: 'right', classes: ['mod-wide'] });
    expect(tooltip()?.textContent).toBe('Formatiert hier');
    expect(tooltip()?.classList.contains('mod-wide')).toBe(true);
    expect(
      tooltip()?.classList.contains('mod-right') || tooltip()?.classList.contains('mod-left'),
    ).toBe(true);

    // Bewegungen innerhalb des Elements lassen ihn stehen, alles andere nimmt ihn weg.
    hover(inner);
    expect(tooltip()).not.toBeNull();
    hover(document.body);
    expect(tooltip()).toBeNull();

    tooltips.display(el, 'Wieder da');
    expect(tooltip()?.textContent).toBe('Wieder da');
    el.remove();
    tooltips.display(el, 'Nicht im Dokument');
    expect(tooltip()).toBeNull();
  });

  it('räumt beim Abmelden auf', () => {
    hover(button('Eins'));
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    detach();
    expect(tooltip()).toBeNull();
    hover(button('Zwei'));
    vi.advanceTimersByTime(TOOLTIP_DELAY);
    expect(tooltip()).toBeNull();
  });
});
