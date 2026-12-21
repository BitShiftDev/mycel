// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IconRegistry } from '../icons/icon-registry';
import { Menu } from './menu';

const icons = new IconRegistry([
  ['x', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
  ['check', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
]);

function key(target: Element, name: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
}

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('Menu', () => {
  it('renders items, icons and separators with the theme structure', () => {
    const menu = new Menu(icons)
      .addSeparator()
      .addItem({ title: 'Schließen', icon: 'x', warning: true, onClick: () => undefined })
      .addSeparator()
      .addItem({ title: 'Gesperrt', disabled: true, onClick: () => undefined })
      .addSeparator();
    menu.showAtPosition({ x: 10, y: 20 }, document);

    const menuEl = document.querySelector('.menu');
    expect(menuEl?.getAttribute('role')).toBe('menu');
    // Trenner am Anfang und am Ende fallen weg.
    expect([...menuEl!.children].map((child) => child.className)).toEqual([
      'menu-item is-warning',
      'menu-separator',
      'menu-item is-disabled',
    ]);
    expect(menuEl?.querySelector('.menu-item-icon svg.svg-icon.x')).not.toBeNull();
    expect(document.activeElement?.textContent).toBe('Schließen');
  });

  it('shows check marks, labels and titles given as DOM', () => {
    const onClick = vi.fn();
    const title = document.createDocumentFragment();
    title.append('Fett ', Object.assign(document.createElement('b'), { textContent: 'markiert' }));
    new Menu(icons)
      .addItem({ title: 'Gruppe', label: true, onClick })
      .addItem({ title, checked: true, onClick })
      .addItem({ title: 'Aus', checked: false, onClick })
      .showAtPosition({ x: 0, y: 0 }, document);

    const [labelEl, onEl, offEl] = document.querySelectorAll<HTMLElement>('.menu-item');
    expect(labelEl?.className).toBe('menu-item is-disabled is-label');
    expect(onEl?.querySelector('.menu-item-title b')?.textContent).toBe('markiert');
    expect(onEl?.getAttribute('aria-checked')).toBe('true');
    expect(onEl?.querySelector('.mod-checked svg')).not.toBeNull();
    expect(offEl?.querySelector('.mod-checked')).toBeNull();
    expect(document.activeElement).toBe(onEl);

    labelEl?.click();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('runs the chosen item once and closes', () => {
    const onClick = vi.fn();
    const onHide = vi.fn();
    const menu = new Menu().addItem({ title: 'Teilen', onClick }).onHide(onHide);
    menu.showAtPosition({ x: 0, y: 0 }, document);

    document.querySelector<HTMLElement>('.menu-item')?.click();
    expect(onClick).toHaveBeenCalledOnce();
    expect(onHide).toHaveBeenCalledOnce();
    expect(menu.isOpen).toBe(false);
    expect(document.querySelector('.menu')).toBeNull();
  });

  it('ignores disabled items', () => {
    const onClick = vi.fn();
    new Menu()
      .addItem({ title: 'Aus', disabled: true, onClick })
      .showAtPosition({ x: 0, y: 0 }, document);
    document.querySelector<HTMLElement>('.menu-item')?.click();
    expect(onClick).not.toHaveBeenCalled();
    expect(document.querySelector('.menu')).not.toBeNull();
  });

  it('moves the focus with the arrow keys, skips disabled items and selects with Enter', () => {
    const chosen: string[] = [];
    const menu = new Menu();
    for (const title of ['Eins', 'Zwei', 'Drei']) {
      menu.addItem({ title, disabled: title === 'Zwei', onClick: () => chosen.push(title) });
    }
    menu.showAtPosition({ x: 0, y: 0 }, document);

    key(document.activeElement!, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Drei');
    key(document.activeElement!, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Eins');
    key(document.activeElement!, 'End');
    key(document.activeElement!, 'Enter');
    expect(chosen).toEqual(['Drei']);
  });

  it('closes with Escape and on a click outside', () => {
    vi.useFakeTimers();
    const menu = new Menu().addItem({ title: 'Eins', onClick: () => undefined });
    menu.showAtPosition({ x: 0, y: 0 }, document);
    key(document.activeElement!, 'Escape');
    expect(menu.isOpen).toBe(false);

    menu.showAtPosition({ x: 0, y: 0 }, document);
    vi.runAllTimers();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu.isOpen).toBe(false);
  });

  it('closes when the window changes its size, for example in full screen', () => {
    const menu = new Menu().addItem({ title: 'Eins', onClick: () => undefined });
    menu.showAtPosition({ x: 0, y: 0 }, document);
    window.dispatchEvent(new Event('resize'));
    expect(menu.isOpen).toBe(false);
    expect(document.querySelector('.menu')).toBeNull();
  });

  it('opens at the position of a mouse event in that event’s document', () => {
    const target = document.createElement('div');
    document.body.append(target);
    const event = new MouseEvent('contextmenu', { clientX: 30, clientY: 40, cancelable: true });
    target.dispatchEvent(event);
    Object.defineProperty(event, 'target', { value: target });

    const menu = new Menu().addItem({ title: 'Eins', onClick: () => undefined });
    menu.showAtMouseEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.querySelector<HTMLElement>('.menu')?.style.left).toBe('30px');
  });
});
