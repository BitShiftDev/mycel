import { EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  BaseView,
  DisposableGroup,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { ContextPane } from './context-pane';
import { CONTEXT_VIEW_TYPE, contextPlugin } from './context-plugin';

class OtherView extends BaseView {
  getViewType(): string {
    return 'andere';
  }
  getDisplayText(): string {
    return 'Andere';
  }
}

async function setup({ design = 'classic', created = false } = {}) {
  TestBed.overrideComponent(ContextPane, { set: { template: '', imports: [] } });
  const adapter = new MemoryVaultAdapter({
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: design }),
  });
  const vault = new Vault(adapter);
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
  workbench.views.register('andere', (leaf) => new OtherView(leaf));
  contextPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache: new MetadataCache(vault, { parser: { parse: async () => ({}) } }),
    search: null,
    injector: TestBed.inject(EnvironmentInjector),
    disposables: new DisposableGroup(),
    created,
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const other = await workspace.ensureDockLeaf('right', 'andere');
  const settle = async () => {
    await workbench.appearance.whenIdle();
    await new Promise((resolve) => setTimeout(resolve));
    await workspace.whenIdle();
  };
  await contextPlugin.onLayoutReady?.(workspace);
  await settle();
  const tabs = () => {
    const { children, current } = other.model.parent;
    return {
      types: children.map((leaf) => workspace.getLeafById(leaf.id)?.view?.getViewType()),
      current,
    };
  };
  return { workbench, workspace, settle, tabs };
}

describe('contextPlugin', () => {
  afterEach(() => (document.body.className = ''));

  it('lässt die rechte Seitenleiste in der klassischen Oberfläche, wie sie ist', async () => {
    const { tabs } = await setup();
    expect(tabs().types).toEqual(['andere']);
  });

  it('steht in der neuen Oberfläche vorn, ohne die Seitenleiste aufzuklappen', async () => {
    const { tabs, workspace } = await setup({ design: 'mycel' });
    expect(tabs()).toEqual({ types: [CONTEXT_VIEW_TYPE, 'andere'], current: 0 });
    expect(workspace.layout.right.collapsed).toBe(true);
  });

  it('ist in einem neuen Vault gleich zu sehen', async () => {
    const { tabs, workspace } = await setup({ design: 'mycel', created: true });
    expect(tabs().current).toBe(0);
    expect(workspace.layout.right.collapsed).toBe(false);
  });

  it('kommt und geht mit der Oberfläche', async () => {
    const { workbench, tabs, settle } = await setup();
    await workbench.appearance.setDesign('mycel');
    await settle();
    expect(tabs()).toEqual({ types: [CONTEXT_VIEW_TYPE, 'andere'], current: 0 });

    await workbench.appearance.setDesign('classic');
    await settle();
    expect(tabs().types).toEqual(['andere']);
  });
});
