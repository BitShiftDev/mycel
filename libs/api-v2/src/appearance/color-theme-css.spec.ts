import type { ColorThemeColors } from '@mycel/core';
import { describe, expect, it } from 'vitest';
import { colorThemeCss, hasLightNavigation } from './color-theme-css';

const css = (light: ColorThemeColors, dark: ColorThemeColors = {}) =>
  colorThemeCss({ id: 'a', name: 'A', light, dark });

describe('colorThemeCss', () => {
  it('bleibt leer, solange nichts gewählt ist', () => {
    expect(css({})).toBe('');
  });

  it('trennt hell und dunkel und leitet Zwischenstufen vom Hintergrund weg ab', () => {
    const result = css({ border: '#808080' }, { border: '#808080' });
    const [light = '', dark = ''] = result.split('body.theme-dark');
    expect(light).toContain('body.theme-light {');
    expect(light).toContain('--color-base-25: #808080;');
    expect(light).toContain('--color-base-40: #5f5f5f;');
    expect(dark).toContain('--color-base-40: #a1a1a1;');
  });

  it('wählt lesbare Schrift auf Akzent, Rot und Tooltips, eine eigene Wahl gewinnt', () => {
    expect(css({ accent: '#102040' })).toContain('--text-on-accent: #ffffff;');
    expect(css({ accent: '#ffe080' })).toContain('--text-on-accent: #000000;');
    expect(css({ accent: '#ffe080' })).toContain('--mycel-text-on-error: #ffffff;');
    expect(css({ accent: '#102040', onAccent: '#ffcc00' })).toContain('--text-on-accent: #ffcc00;');
    expect(css({ text: '#202020' })).toContain('--mycel-text-on-message: #ffffff;');
    expect(css({}, { text: '#eeeeee' })).toContain('--mycel-text-on-message: #000000;');
    expect(css({ red: '#ffb0b0' })).toContain('--mycel-text-on-error: #000000;');
  });

  it('setzt bunte Farben als Kanäle, weil Callouts sie so erwarten', () => {
    expect(css({ blue: '#0a141e' })).toContain('--color-blue-rgb: 10, 20, 30;');
  });

  it('macht Text auf einer neuen Navigation lesbar', () => {
    const light = css({ navBackground: '#ffffff' });
    expect(light).toContain('--mycel-nav-text: #141414;');
    expect(light).toContain('--mycel-nav-raised: #e0e0e0;');
    expect(css({ navBackground: '#000000' })).toContain('--mycel-nav-text: #ebebeb;');
    expect(css({ navBackground: '#ffffff', navText: '#ff0000' })).toContain(
      '--mycel-nav-text: #ff0000;',
    );
    expect(hasLightNavigation({ navBackground: '#ffffff' })).toBe(true);
    expect(hasLightNavigation({ navBackground: '#102040' })).toBe(false);
    expect(hasLightNavigation({})).toBe(false);
  });

  it('färbt Überschriften in Leseansicht und Editor', () => {
    const result = css({}, { heading: '#ff8800' });
    expect(result).toContain(':where(body.theme-dark) .markdown-rendered :is(h1');
    expect(result).toContain(':where(body.theme-dark) .markdown-source-view .cm-header');
    expect(result).not.toContain('theme-light');
  });
});
