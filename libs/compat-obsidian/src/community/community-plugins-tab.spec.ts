// @vitest-environment jsdom
import { MemoryVaultAdapter, Workbench, type IssueReporter } from '@mycel/api-v2';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import type { CommunityPluginInfo, CommunityPlugins } from './community-plugins';
import { CommunityPluginsTab } from './community-plugins-tab';

function plugin(overrides: Partial<CommunityPluginInfo>): CommunityPluginInfo {
  return {
    id: 'kalender',
    folder: 'kalender',
    manifest: {
      id: 'kalender',
      name: 'Kalender',
      version: '1.0.0',
      minAppVersion: '0.0.0',
      description: '',
      author: '',
    },
    enabled: true,
    loaded: false,
    loading: false,
    error: null,
    source: null,
    update: null,
    ...overrides,
  } as CommunityPluginInfo;
}

/** Nur, was der Tab beim Zeichnen fragt. */
function fakePlugins(installed: readonly CommunityPluginInfo[]): CommunityPlugins {
  return {
    onChange: () => ({ dispose: () => undefined }),
    refresh: async () => undefined,
    plugins: () => installed,
    missingSymbols: () => [],
    capabilities: async () => [],
    setEnabled: async () => undefined,
    setRestricted: async () => undefined,
    canInstall: false,
    restricted: false,
    checkingUpdates: false,
  } as unknown as CommunityPlugins;
}

function render(installed: readonly CommunityPluginInfo[]) {
  const open = vi.fn();
  const workbench = new Workbench({
    document,
    vault: new MemoryVaultAdapter({}),
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  // Die Bedienelemente der Einstellungen holen Icons über die aktuelle App.
  new App(workbench);
  workbench.provideIssueReporter({ open } as unknown as IssueReporter);
  const tab = new CommunityPluginsTab(workbench, fakePlugins(installed), async () => false);
  document.body.append(tab.containerEl);
  tab.display();
  return { tab, open };
}

afterEach(() => document.body.replaceChildren());

describe('CommunityPluginsTab', () => {
  it('zeigt neben dem Fehler eines Plugins einen stillen, traurigen Myko', () => {
    const { tab, open } = render([plugin({ error: 'onload() warf: x ist undefined' })]);
    const row = tab.containerEl.querySelector<HTMLElement>('[data-plugin-id="kalender"]')!;
    const error = row.querySelector<HTMLElement>('.setting-item-error')!;
    expect(error.textContent).toBe('onload() warf: x ist undefined');
    expect(error.classList).toContain('mycel-plugin-error');
    const mascot = error.querySelector<HTMLImageElement>('.mycel-mascot')!;
    expect(mascot.dataset['pose']).toBe('traurig');
    expect(mascot.src).toMatch(/mascot\/myko-traurig\.svg$/);

    [...row.querySelectorAll('button')].find((b) => b.textContent === 'Fehler melden …')?.click();
    expect(open).toHaveBeenCalledWith({ kind: 'plugin', pluginId: 'kalender' });
  });

  it('lässt Plugins ohne Fehler ohne Myko', () => {
    const { tab } = render([plugin({ loaded: true })]);
    expect(tab.containerEl.querySelector('.mycel-mascot')).toBeNull();
  });
});
