// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { IconRegistry, PLACEHOLDER_ICON } from './icon-registry';

const CIRCLE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>';

describe('IconRegistry', () => {
  it('resolves names and the lucide- alias', () => {
    const registry = new IconRegistry([['circle', CIRCLE]]);
    expect(registry.get('circle')).toBe(CIRCLE);
    expect(registry.get('lucide-circle')).toBe(CIRCLE);
    expect(registry.has('lucide-circle')).toBe(true);
  });

  it('records missing names for the next icon package', () => {
    const registry = new IconRegistry();
    expect(registry.get('dice')).toBeNull();
    expect(registry.get('calendar')).toBeNull();
    expect(registry.missingNames()).toEqual(['calendar', 'dice']);
  });

  it('removes an added icon on dispose', () => {
    const registry = new IconRegistry();
    registry.add('circle', CIRCLE).dispose();
    expect(registry.has('circle')).toBe(false);
  });

  it('creates SVG elements with the icon classes', () => {
    const registry = new IconRegistry([['circle', CIRCLE]]);
    const svg = registry.createElement(document, 'circle');
    expect(svg?.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg?.classList.contains('svg-icon')).toBe(true);
    expect(svg?.querySelector('circle')).not.toBeNull();
  });

  it('falls back to the placeholder on request', () => {
    const registry = new IconRegistry();
    expect(registry.createElement(document, 'dice')).toBeNull();
    const svg = registry.createElement(document, 'dice', { placeholder: true });
    expect(svg?.outerHTML).toContain('stroke-dasharray');
    expect(PLACEHOLDER_ICON).toContain('viewBox="0 0 24 24"');
  });

  it('drops scripts from SVG sources', () => {
    const registry = new IconRegistry([
      ['evil', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
    ]);
    expect(registry.createElement(document, 'evil')?.querySelector('script')).toBeNull();
  });
});
