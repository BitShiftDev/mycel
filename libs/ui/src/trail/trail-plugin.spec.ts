import {
  DisposableGroup,
  MemoryVaultAdapter,
  VaultConfig,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { trailPlugin } from './trail-plugin';

async function setup(design: 'classic' | 'mycel') {
  const adapter = new MemoryVaultAdapter({
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: design }),
  });
  const config = new VaultConfig(adapter);
  await config.load();
  const workbench = new Workbench({
    document,
    vault: adapter,
    config,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  await workbench.appearance.start();
  const disposables = new DisposableGroup();
  trailPlugin.load({ workbench, disposables } as never);
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  await trailPlugin.onLayoutReady?.(workspace);
  return { workbench, workspace, disposables };
}

describe('trailPlugin', () => {
  afterEach(() => (document.body.className = ''));

  it('lässt Links klassisch, wie sie sind', async () => {
    const { workspace } = await setup('classic');
    expect(workspace.trailsEnabled).toBe(false);
  });

  it('gilt in der neuen Oberfläche und geht mit ihr aus und an', async () => {
    const { workbench, workspace, disposables } = await setup('mycel');
    expect(workspace.trailsEnabled).toBe(true);
    await workbench.appearance.setDesign('classic');
    expect(workspace.trailsEnabled).toBe(false);
    await workbench.appearance.setDesign('mycel');
    expect(workspace.trailsEnabled).toBe(true);
    disposables.dispose();
    await workbench.appearance.setDesign('classic');
    expect(workspace.trailsEnabled).toBe(true);
  });
});
