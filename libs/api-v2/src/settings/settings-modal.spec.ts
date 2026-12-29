// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryVaultAdapter } from '@mycel/core';
import type { Disposable } from '../lifecycle/disposable';
import { Workbench, type SettingTabContribution } from '../workbench/workbench';
import { SettingsModal } from './settings-modal';

let detachKeys: Disposable | undefined;

function setup() {
  const workbench = new Workbench({
    document,
    vault: new MemoryVaultAdapter(),
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  detachKeys = workbench.keymap.attach(document);
  return { workbench, modal: new SettingsModal(workbench) };
}

function tab(id: string, group?: 'app' | 'plugins') {
  const containerEl = document.createElement('div');
  const contribution = {
    id,
    name: `Tab ${id}`,
    containerEl,
    ...(group === undefined ? {} : { group }),
    display: vi.fn(() => {
      containerEl.textContent = `Inhalt ${id}`;
    }),
    hide: vi.fn(() => containerEl.replaceChildren()),
  } satisfies SettingTabContribution;
  return contribution;
}

const navTitles = () =>
  [...document.querySelectorAll('.vertical-tab-nav-item')].map((el) => el.textContent);

afterEach(() => {
  detachKeys?.dispose();
  document.body.replaceChildren();
});

describe('SettingsModal', () => {
  it('lists app tabs before plugin tabs and shows the first one', () => {
    const { workbench, modal } = setup();
    const plugin = tab('plugin', 'plugins');
    const general = tab('general');
    workbench.settingTabs.add(plugin);
    workbench.settingTabs.add(general);

    modal.open();

    expect(document.querySelector('.modal.mod-settings')).not.toBeNull();
    expect(
      [...document.querySelectorAll('.vertical-tab-header-group-title')].map(
        (el) => el.textContent,
      ),
    ).toEqual(['Optionen', 'Plugin-Optionen']);
    expect(navTitles()).toEqual(['Tab general', 'Tab plugin']);
    expect(general.display).toHaveBeenCalledOnce();
    expect(document.querySelector('.vertical-tab-content-container')?.textContent).toBe(
      'Inhalt general',
    );
    expect(document.querySelector('.vertical-tab-nav-item.is-active')?.textContent).toBe(
      'Tab general',
    );
  });

  it('hides the previous tab when switching and when closing', () => {
    const { workbench, modal } = setup();
    const first = tab('first');
    const second = tab('second', 'plugins');
    workbench.settingTabs.add(first);
    workbench.settingTabs.add(second);
    modal.open();

    document.querySelector<HTMLElement>('[data-setting-tab="second"]')?.click();
    expect(first.hide).toHaveBeenCalledOnce();
    expect(modal.activeTabId).toBe('second');
    expect(first.containerEl.isConnected).toBe(false);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(second.hide).toHaveBeenCalledOnce();
    expect(document.querySelector('.modal-container')).toBeNull();
    expect(modal.isOpen).toBe(false);
  });

  it('opens a requested tab directly', () => {
    const { workbench, modal } = setup();
    workbench.settingTabs.add(tab('first'));
    const wanted = tab('wanted');
    workbench.settingTabs.add(wanted);

    modal.open('wanted');
    expect(modal.activeTabId).toBe('wanted');
    expect(wanted.display).toHaveBeenCalledOnce();
  });

  it('follows tabs that are added or removed while open', () => {
    const { workbench, modal } = setup();
    workbench.settingTabs.add(tab('general'));
    const pluginTab = tab('plugin', 'plugins');
    const registration = workbench.settingTabs.add(pluginTab);
    modal.open('plugin');

    workbench.settingTabs.add(tab('late', 'plugins'));
    expect(navTitles()).toEqual(['Tab general', 'Tab plugin', 'Tab late']);

    registration.dispose();
    expect(pluginTab.hide).toHaveBeenCalledOnce();
    expect(navTitles()).toEqual(['Tab general', 'Tab late']);
    expect(modal.activeTabId).toBe('general');
  });

  it('shows an empty state without tabs and survives a failing tab', () => {
    const { workbench, modal } = setup();
    modal.open();
    expect(document.querySelector('.mycel-settings-empty')).not.toBeNull();
    modal.close();

    const broken = tab('broken');
    broken.display.mockImplementation(() => {
      throw new Error('kaputt');
    });
    workbench.settingTabs.add(broken);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    modal.open();
    expect(document.querySelector('.setting-item-error')?.textContent).toContain('kaputt');
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

describe('auf dem Handy', () => {
  afterEach(() => void delete (globalThis as { mycelHost?: unknown }).mycelHost);

  it('zeigt erst die Liste, dann einen Tab, und Escape führt schrittweise zurück', () => {
    (globalThis as { mycelHost?: unknown }).mycelHost = { ipcRenderer: {} };
    const { workbench, modal } = setup();
    const first = tab('a');
    workbench.settingTabs.add(first);
    const dialog = () => document.querySelector('.mod-settings');
    const escape = () =>
      dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    modal.open();
    expect(first.display).not.toHaveBeenCalled();
    expect(dialog()?.className).not.toContain('mod-page');

    document.querySelector<HTMLElement>('[data-setting-tab="a"]')!.click();
    expect(dialog()?.className).toContain('mod-page');
    expect(document.querySelector('.mycel-settings-page-title')?.textContent).toBe('Tab a');

    escape();
    expect(first.hide).toHaveBeenCalled();
    expect(dialog()?.className).not.toContain('mod-page');
    escape();
    expect(dialog()).toBeNull();
  });
});
