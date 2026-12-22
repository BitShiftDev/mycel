import type { EnvironmentInjector } from '@angular/core';
import {
  DisposableGroup,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
} from '@mycel/api-v2';
import { MORE_OPEN_CLASS, MORE_OPEN_KEY, navigationPlugin } from './navigation-plugin';

function load() {
  const adapter = new MemoryVaultAdapter({});
  const vault = new Vault(adapter);
  const ribbonEl = document.createElement('div');
  const disposables = new DisposableGroup();
  navigationPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench: new Workbench({
      document,
      vault: adapter,
      config: new VaultConfig(adapter),
      ribbonEl,
      statusBarEl: document.createElement('div'),
      isMac: false,
    }),
    vault,
    metadataCache: new MetadataCache(vault, { parser: { parse: async () => ({}) } }),
    search: null,
    injector: {} as EnvironmentInjector,
    disposables,
  });
  const more = ribbonEl.querySelector<HTMLElement>('.mycel-ribbon-more');
  if (!more) throw new Error('„Mehr“ fehlt');
  return { ribbonEl, more, disposables };
}

describe('navigationPlugin', () => {
  afterEach(() => localStorage.removeItem(MORE_OPEN_KEY));

  it('klappt „Mehr“ auf und merkt sich das auf dem Gerät', () => {
    const { ribbonEl, more } = load();
    expect(more.getAttribute('aria-expanded')).toBe('false');

    more.click();
    expect(ribbonEl.classList).toContain(MORE_OPEN_CLASS);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(load().ribbonEl.classList).toContain(MORE_OPEN_CLASS);

    more.click();
    expect(ribbonEl.classList).not.toContain(MORE_OPEN_CLASS);
    expect(load().ribbonEl.classList).not.toContain(MORE_OPEN_CLASS);
  });

  it('räumt beim Schließen des Vaults auf', () => {
    localStorage.setItem(MORE_OPEN_KEY, 'true');
    const { ribbonEl, disposables } = load();
    disposables.dispose();
    expect(ribbonEl.classList).not.toContain(MORE_OPEN_CLASS);
    expect(ribbonEl.querySelector('.mycel-ribbon-more')).toBeNull();
  });
});
