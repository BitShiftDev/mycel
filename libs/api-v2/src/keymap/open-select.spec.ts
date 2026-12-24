// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Keymap } from './keymap';

describe('Aufgeklappte Auswahlfelder', () => {
  let detach = () => {};

  function setup() {
    const keymap = new Keymap({ isMac: false });
    const close = vi.fn(() => false);
    keymap.rootScope.register([], 'Escape', close);
    const attached = keymap.attach(document);
    detach = () => attached.dispose();
    document.body.innerHTML = '<form><select><option tabindex="-1">A</option></select></form>';
    return {
      close,
      form: document.querySelector('form')!,
      select: document.querySelector('select')!,
      option: document.querySelector('option')!,
    };
  }

  const escape = () =>
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

  afterEach(() => {
    detach();
    document.body.replaceChildren();
  });

  it('lässt Tasten in der Liste, am geschlossenen Feld gelten sie wie sonst', () => {
    const { close, form, select, option } = setup();
    const onForm = vi.fn();
    form.addEventListener('keydown', onForm);

    const inList = escape();
    option.dispatchEvent(inList);
    expect(close).not.toHaveBeenCalled();
    expect(onForm).not.toHaveBeenCalled();
    expect(inList.defaultPrevented).toBe(false);

    select.dispatchEvent(escape());
    expect(close).toHaveBeenCalledOnce();
    expect(onForm).toHaveBeenCalledOnce();
  });

  it('gibt dem Feld den Fokus zurück, bevor es die Wahl meldet', () => {
    const { select, option } = setup();
    option.focus();
    expect(document.activeElement).toBe(option);
    select.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.activeElement).toBe(select);
  });
});
