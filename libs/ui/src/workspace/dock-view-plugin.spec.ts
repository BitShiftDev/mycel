import type { Workspace } from '@mycel/api-v2';
import { dockViewPlugin } from './dock-view-plugin';

const plugin = dockViewPlugin({
  id: 'beispiel',
  viewType: 'beispiel',
  side: 'right',
  commandName: 'Beispiel anzeigen',
  icon: 'info',
  createView: () => {
    throw new Error('wird hier nicht gebraucht');
  },
});

describe('dockViewPlugin', () => {
  it('legt den Tab an, ohne auf das Laden seiner Ansicht zu warten', () => {
    const ensureDockLeaf = vi.fn(() => new Promise<never>(() => undefined));

    const result = plugin.onLayoutReady?.({ ensureDockLeaf } as unknown as Workspace);

    expect(ensureDockLeaf).toHaveBeenCalledWith('right', 'beispiel');
    expect(result).toBeUndefined();
  });
});
