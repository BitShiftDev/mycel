// @vitest-environment jsdom
import { MemoryVaultAdapter, Workbench } from '@mycel/api-v2';
import { describe, expect, it } from 'vitest';
import { App } from './app';
import {
  arrayBufferToBase64,
  arrayBufferToHex,
  base64ToArrayBuffer,
  hexToArrayBuffer,
} from './binary';
import { addIcon, getIcon, removeIcon } from './icons';
import { sanitizeHTMLToDom } from './sanitize';
import { setTooltip } from './tooltip';

const bytes = (...values: number[]) => new Uint8Array(values).buffer;

describe('binary helpers', () => {
  it('round-trips Base64 and hex', () => {
    expect(arrayBufferToBase64(bytes(77, 121, 99))).toBe('TXlj');
    expect([...new Uint8Array(base64ToArrayBuffer('TXlj'))]).toEqual([77, 121, 99]);
    expect(arrayBufferToHex(bytes(0, 15, 255))).toBe('000fff');
    expect([...new Uint8Array(hexToArrayBuffer('000fff'))]).toEqual([0, 15, 255]);
  });
});

describe('sanitizeHTMLToDom', () => {
  it('keeps structure but drops scripts and handlers', () => {
    new App(
      new Workbench({
        document,
        vault: new MemoryVaultAdapter({}),
        ribbonEl: document.createElement('div'),
        statusBarEl: document.createElement('div'),
      }),
    );
    const host = document.createElement('div');
    host.append(sanitizeHTMLToDom('<b onclick="x()">fett</b><script>alert(1)</script>'));
    expect(host.innerHTML).toBe('<b>fett</b>');
  });
});

describe('setTooltip and removeIcon', () => {
  it('sets the tooltip as aria-label with its placement', () => {
    const el = document.createElement('div');
    setTooltip(el, 'Hilfe', { placement: 'top' });
    expect(el.getAttribute('aria-label')).toBe('Hilfe');
    expect(el.getAttribute('data-tooltip-position')).toBe('top');
    setTooltip(el, '');
    expect(el.hasAttribute('aria-label')).toBe(false);
  });

  it('removes icons that plugins added', () => {
    new App(
      new Workbench({
        document,
        vault: new MemoryVaultAdapter({}),
        ribbonEl: document.createElement('div'),
        statusBarEl: document.createElement('div'),
      }),
    );
    addIcon('plugin-icon', '<circle cx="50" cy="50" r="40"/>');
    expect(getIcon('plugin-icon')).not.toBeNull();
    removeIcon('plugin-icon');
    expect(getIcon('plugin-icon')).toBeNull();
  });
});
