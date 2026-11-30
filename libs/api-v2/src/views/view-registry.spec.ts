import { describe, expect, it, vi } from 'vitest';
import type { WorkspaceView } from './view';
import { ViewRegistry } from './view-registry';

const factory = () => ({}) as WorkspaceView;

describe('ViewRegistry', () => {
  it('registers view types once and reports changes', () => {
    const registry = new ViewRegistry();
    const listener = vi.fn();
    registry.onChange(listener);

    const registration = registry.register('graph', factory);
    expect(registry.get('graph')).toBe(factory);
    expect(() => registry.register('graph', factory)).toThrow(/bereits/);

    registration.dispose();
    expect(registry.get('graph')).toBeNull();
    expect(listener.mock.calls).toEqual([['graph'], ['graph']]);
  });

  it('maps extensions case-insensitively and frees them again', () => {
    const registry = new ViewRegistry();
    const registration = registry.registerExtensions(['md', 'Markdown'], 'markdown');

    expect(registry.typeForExtension('MD')).toBe('markdown');
    expect(registry.typeForExtension('markdown')).toBe('markdown');
    expect(() => registry.registerExtensions(['md'], 'andere')).toThrow(/md/);

    registration.dispose();
    expect(registry.typeForExtension('md')).toBeNull();
  });
});
