// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { LazySettingTab, type SettingTabView } from './lazy-setting-tab';

function setup() {
  const display = vi.fn();
  const hide = vi.fn();
  let finish: (view: SettingTabView) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const load = vi.fn(
    (_containerEl: HTMLElement) =>
      new Promise<SettingTabView>((resolve, reject) => {
        finish = resolve;
        fail = reject;
      }),
  );
  const tab = new LazySettingTab(document, { id: 'x', name: 'X', className: 'mycel-x', load });
  return {
    tab,
    load,
    display,
    hide,
    finish: () => finish({ display, hide }),
    fail: () => fail(new Error('weg')),
  };
}

describe('LazySettingTab', () => {
  it('lädt den Inhalt erst beim Öffnen und nur einmal', async () => {
    const { tab, load, display, hide, finish } = setup();
    expect(tab.containerEl.className).toBe('vertical-tab-content mycel-x');
    expect(load).not.toHaveBeenCalled();
    const first = tab.display();
    finish();
    await first;
    expect(load).toHaveBeenCalledWith(tab.containerEl);
    tab.hide();
    await tab.display();
    expect(load).toHaveBeenCalledTimes(1);
    expect(display).toHaveBeenCalledTimes(2);
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('zeichnet nicht, wenn der Tab beim Laden schon wieder zu ist', async () => {
    const { tab, display, finish } = setup();
    const opened = tab.display();
    tab.hide();
    finish();
    await opened;
    expect(display).not.toHaveBeenCalled();
  });

  it('zeichnet einmal, wenn der Tab beim Laden noch einmal aufgeht', async () => {
    const { tab, load, display, finish } = setup();
    const first = tab.display();
    tab.hide();
    const second = tab.display();
    finish();
    await Promise.all([first, second]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(display).toHaveBeenCalledTimes(1);
  });

  it('versucht es nach einem Fehler beim nächsten Öffnen wieder', async () => {
    const { tab, load, display, finish, fail } = setup();
    const first = tab.display();
    fail();
    await expect(first).rejects.toThrow('weg');
    const second = tab.display();
    finish();
    await second;
    expect(load).toHaveBeenCalledTimes(2);
    expect(display).toHaveBeenCalledTimes(1);
  });
});
