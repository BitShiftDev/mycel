// @vitest-environment jsdom
import { IconRegistry, MemoryVaultAdapter, Workbench } from '@mycel/api-v2';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { Component } from '../api/component';
import { Menu } from './menu';

beforeEach(() => {
  new App(
    new Workbench({
      document,
      vault: new MemoryVaultAdapter({}),
      ribbonEl: document.createElement('div'),
      statusBarEl: document.createElement('div'),
      icons: new IconRegistry([['check', '<svg xmlns="http://www.w3.org/2000/svg"></svg>']]),
    }),
  );
});

afterEach(() => document.body.replaceChildren());

const titles = () =>
  [...document.querySelectorAll('.menu > *')].map((el) =>
    el.classList.contains('menu-separator') ? '—' : el.textContent,
  );

describe('Menu', () => {
  it('builds items through the callbacks and runs the chosen one', () => {
    const onClick = vi.fn();
    const menu = new Menu()
      .addItem((item) => item.setTitle('Öffnen').setIcon('check').onClick(onClick))
      .addSeparator()
      .addItem((item) => item.setTitle('Gesperrt').setDisabled(true))
      .addItem((item) => item.setTitle('Aktiv').setChecked(true));
    const onHide = vi.fn();
    menu.onHide(onHide);
    menu.showAtPosition({ x: 5, y: 5 });

    expect(titles()).toEqual(['Öffnen', '—', 'Gesperrt', 'Aktiv']);
    expect(document.querySelector('[aria-checked="true"]')?.textContent).toBe('Aktiv');
    document.querySelector<HTMLElement>('.menu-item')!.click();
    expect(onClick).toHaveBeenCalledOnce();
    expect(document.querySelector('.menu')).toBeNull();
    expect(onHide).toHaveBeenCalledOnce();
  });

  it('groups items by section in the order the sections first appear', () => {
    new Menu()
      .addItem((item) => item.setTitle('A1').setSection('a'))
      .addItem((item) => item.setTitle('B1').setSection('b'))
      .addItem((item) => item.setTitle('A2').setSection('a'))
      .showAtPosition({ x: 0, y: 0 });
    expect(titles()).toEqual(['A1', 'A2', '—', 'B1']);
  });

  it('is a component that loads while shown', () => {
    const menu = new Menu().addItem((item) => item.setTitle('x'));
    const child = new Component();
    const unloaded = vi.spyOn(child, 'onunload');
    menu.showAtPosition({ x: 0, y: 0 });
    menu.addChild(child);
    menu.hide();
    expect(unloaded).toHaveBeenCalledOnce();
  });

  it('opens at the event when created with forEvent', async () => {
    const target = document.body.appendChild(document.createElement('div'));
    const event = new MouseEvent('contextmenu', { clientX: 3, clientY: 4 });
    Object.defineProperty(event, 'target', { value: target });
    Menu.forEvent(event).addItem((item) => item.setTitle('Später ergänzt'));
    await Promise.resolve();
    expect(titles()).toEqual(['Später ergänzt']);
  });

  it('opens submenus from setSubmenu and keeps their element and lifecycle', () => {
    const onClick = vi.fn();
    const onSubmenuHide = vi.fn();
    let submenu: Menu | null = null;
    const menu = new Menu().addItem((item) => {
      submenu = item.setTitle('Ausrichten').setSubmenu();
      expect(item.setSubmenu()).toBe(submenu);
      expect(item.submenu).toBe(submenu);
      submenu.dom.classList.add('plugin-submenu');
      submenu.addItem((sub) => sub.setTitle('Links').onClick(onClick));
      submenu.onHide(onSubmenuHide);
    });
    menu.showAtPosition({ x: 0, y: 0 });
    document.querySelector<HTMLElement>('.menu-item.has-submenu')!.click();

    const submenuEl = document.querySelector<HTMLElement>('.menu.plugin-submenu');
    expect(submenuEl).toBe(submenu!.dom);
    expect(submenu!.items.map((item) => item.title)).toEqual(['Links']);
    submenuEl!.querySelector<HTMLElement>('.menu-item')!.click();
    expect(onClick).toHaveBeenCalledOnce();
    expect(onSubmenuHide).toHaveBeenCalledOnce();
    expect(document.querySelector('.menu')).toBeNull();
  });

  it('lists its items for plugins that read menu.items', () => {
    const menu = new Menu()
      .addItem((item) => item.setTitle('A').setSection('a'))
      .addSeparator()
      .addItem((item) => item.setTitle('B').setSection('b'));
    expect(menu.items.filter((item) => item.section === 'b').map((item) => item.title)).toEqual([
      'B',
    ]);
    expect(menu.dom.classList.contains('menu')).toBe(true);
  });
});
