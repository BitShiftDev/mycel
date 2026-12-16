// @vitest-environment jsdom
/**
 * Bauplan 9.2, Zeile 4: Plugins aus dem Release eines GitHub-Repos installieren, aktualisieren und
 * deinstallieren. Der Download ist nachgebaut; was der Main-Prozess dabei prüft, testet
 * `plugin-release-ipc.spec.ts`.
 */
import {
  MemoryVaultAdapter,
  SettingsModal,
  Workbench,
  type Disposable,
  type PluginRelease,
  type PluginReleaseResult,
} from '@mycel/api-v2';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { CommunityPlugins, type PluginTrust } from './community-plugins';
import { CommunityPluginsTab } from './community-plugins-tab';
import { confirmPluginInstall } from './install-prompt';
import {
  checkPluginUpdate,
  preparePluginInstall,
  type PluginInstallPlan,
  type PluginReleaseSource,
} from './plugin-install';
import { PLUGIN_SOURCES_FILE } from './plugin-sources';

const FIXTURE_DIR = join(process.cwd(), 'libs/compat-obsidian/test-fixtures/sample-plugin');
const SAMPLE_MAIN = readFileSync(join(FIXTURE_DIR, 'main.js'), 'utf8');
const DIR = '.obsidian/plugins/mycel-sample';

function manifest(version: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 'mycel-sample',
    name: 'Mycel Sample',
    version,
    minAppVersion: '0.15.0',
    author: 'Mycel',
    ...extra,
  });
}

function release(version: string, overrides: Partial<PluginRelease> = {}): PluginReleaseResult {
  return {
    ok: true,
    release: {
      repo: 'mycel/sample',
      tag: version,
      url: `https://github.com/mycel/sample/releases/tag/${version}`,
      manifest: manifest(version),
      main: SAMPLE_MAIN,
      styles: '.mycel-sample { color: var(--text-normal); }',
      ...overrides,
    },
  };
}

function source(result: PluginReleaseResult | (() => PluginReleaseResult)) {
  const fetch = vi.fn(async (_repo: string, withCode: boolean) => {
    const value = typeof result === 'function' ? result() : result;
    if (!value.ok || withCode) return value;
    return { ...value, release: { ...value.release, main: null, styles: null } };
  });
  return { fetch } satisfies PluginReleaseSource;
}

let detachKeys: Disposable | undefined;
let manager: CommunityPlugins | undefined;

function setup(files: Record<string, string>, releases: PluginReleaseSource, trusted = true) {
  document.body.innerHTML = '<div class="workspace-ribbon"></div><div class="status-bar"></div>';
  const vault = new MemoryVaultAdapter(files);
  const workbench = new Workbench({
    document,
    vault,
    ribbonEl: document.querySelector<HTMLElement>('.workspace-ribbon')!,
    statusBarEl: document.querySelector<HTMLElement>('.status-bar')!,
  });
  detachKeys = workbench.keymap.attach(document);
  let isTrusted = trusted;
  const trust: PluginTrust = {
    isTrusted: () => isTrusted,
    setTrusted: (value) => {
      isTrusted = value;
    },
  };
  manager = new CommunityPlugins({
    app: new App(workbench),
    trust,
    nativeRequire: (id) => ({ native: id }),
    releases,
  });
  return { vault, workbench, manager };
}

const ribbon = () => document.querySelector('.mycel-sample-ribbon');

async function plan(releases: PluginReleaseSource, input = 'mycel/sample') {
  const prepared = await preparePluginInstall(releases, input, () => null);
  if (!prepared.ok) throw new Error(prepared.message);
  return prepared.plan;
}

afterEach(() => {
  manager?.dispose();
  manager = undefined;
  detachKeys?.dispose();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

describe('preparePluginInstall', () => {
  it('checks the release and analyses the new code', async () => {
    const releases = source(release('1.0.0'));
    const prepared = await preparePluginInstall(
      releases,
      'https://github.com/mycel/sample',
      () => null,
    );
    expect(releases.fetch).toHaveBeenCalledWith('mycel/sample', true);
    expect(prepared).toMatchObject({
      ok: true,
      plan: {
        repo: 'mycel/sample',
        tag: '1.0.0',
        manifest: { id: 'mycel-sample' },
        existing: null,
      },
    });
  });

  it('refuses invalid input before asking GitHub', async () => {
    const releases = source(release('1.0.0'));
    const prepared = await preparePluginInstall(releases, 'gitlab.com/a/b', () => null);
    expect(prepared).toMatchObject({ ok: false, message: expect.stringContaining('owner/repo') });
    expect(releases.fetch).not.toHaveBeenCalled();
  });

  it('passes on the plain text of a failed download', async () => {
    const prepared = await preparePluginInstall(
      source({ ok: false, error: { code: 'no-release', repo: 'mycel/sample' } }),
      'mycel/sample',
      () => null,
    );
    expect(prepared).toMatchObject({ ok: false, message: expect.stringContaining('keinen') });
  });

  it('refuses unsafe ids and plugins that need a newer API', async () => {
    const unsafe = await preparePluginInstall(
      source(release('1.0.0', { manifest: manifest('1.0.0', { id: '../../evil' }) })),
      'mycel/sample',
      () => null,
    );
    expect(unsafe).toMatchObject({ ok: false, message: expect.stringContaining('ungültige ID') });
    const newer = await preparePluginInstall(
      source(release('1.0.0', { manifest: manifest('1.0.0', { minAppVersion: '99.0.0' }) })),
      'mycel/sample',
      () => null,
    );
    expect(newer).toMatchObject({ ok: false, message: expect.stringContaining('99.0.0') });
  });

  it('marks an installed id as the plugin it replaces', async () => {
    const prepared = await preparePluginInstall(source(release('1.1.0')), 'mycel/sample', () => ({
      version: '1.0.0',
      repo: 'mycel/sample',
    }));
    expect(prepared).toMatchObject({
      ok: true,
      plan: { existing: { version: '1.0.0', repo: 'mycel/sample' } },
    });
  });
});

describe('checkPluginUpdate', () => {
  it('compares the version of the latest release with the installed one', async () => {
    await expect(
      checkPluginUpdate(source(release('1.1.0')), 'mycel/sample', '1.0.0'),
    ).resolves.toEqual({ state: 'available', update: { version: '1.1.0', repo: 'mycel/sample' } });
    await expect(
      checkPluginUpdate(source(release('1.0.0')), 'mycel/sample', '1.0.0'),
    ).resolves.toEqual({ state: 'current' });
    await expect(
      checkPluginUpdate(
        source({ ok: false, error: { code: 'rate-limited', resetAt: null } }),
        'mycel/sample',
        '1.0.0',
      ),
    ).resolves.toMatchObject({ state: 'failed', code: 'rate-limited' });
  });
});

describe('CommunityPlugins: Installation', () => {
  it('writes the files, records the source, enables and loads the plugin', async () => {
    const releases = source(release('1.0.0'));
    const { manager, vault } = setup({}, releases);
    await manager.start();

    await manager.install(await plan(releases), { enable: true });

    expect(await vault.read(`${DIR}/main.js`)).toBe(SAMPLE_MAIN);
    expect(await vault.read(`${DIR}/styles.css`)).toContain('mycel-sample');
    expect(JSON.parse(await vault.read(`${DIR}/manifest.json`))).toMatchObject({
      version: '1.0.0',
    });
    expect(JSON.parse(await vault.read('.obsidian/community-plugins.json'))).toEqual([
      'mycel-sample',
    ]);
    expect(JSON.parse(await vault.read(PLUGIN_SOURCES_FILE))).toMatchObject({
      'mycel-sample': { repo: 'mycel/sample', version: '1.0.0', tag: '1.0.0' },
    });
    expect(ribbon()).not.toBeNull();
    expect(manager.plugins()[0]).toMatchObject({
      loaded: true,
      source: { repo: 'mycel/sample' },
    });
  });

  it('only enables in restricted mode and loads nothing', async () => {
    const releases = source(release('1.0.0'));
    const { manager } = setup({}, releases, false);
    await manager.start();
    await manager.install(await plan(releases), { enable: true });
    expect(manager.plugins()[0]).toMatchObject({ enabled: true, loaded: false });
    expect(ribbon()).toBeNull();
  });

  it('updates a running plugin, keeps data.json and drops styles the release no longer has', async () => {
    let current = release('1.0.0');
    const releases = source(() => current);
    const { manager, vault } = setup({ [`${DIR}/data.json`]: '{"keep":true}' }, releases);
    await manager.start();
    await manager.install(await plan(releases), { enable: true });

    current = release('1.1.0', { styles: null });
    await manager.checkForUpdates();
    expect(manager.plugins()[0]?.update).toEqual({
      state: 'available',
      update: { version: '1.1.0', repo: 'mycel/sample' },
    });
    // Ohne Code: die Suche lädt nur das Manifest.
    expect(releases.fetch).toHaveBeenLastCalledWith('mycel/sample', false);

    const prepared = await manager.prepareUpdate('mycel-sample');
    expect(prepared).toMatchObject({ ok: true, plan: { existing: { version: '1.0.0' } } });
    if (!prepared.ok) return;
    await manager.install(prepared.plan);

    expect(await vault.read(`${DIR}/data.json`)).toBe('{"keep":true}');
    expect(await vault.stat(`${DIR}/styles.css`)).toBeNull();
    expect(manager.plugins()[0]).toMatchObject({
      manifest: { version: '1.1.0' },
      loaded: true,
      update: null,
    });
    expect(ribbon()).not.toBeNull();
  });

  it('stops looking for updates when GitHub refuses more requests', async () => {
    const releases = source({ ok: false, error: { code: 'rate-limited', resetAt: null } });
    const sources = {
      a: { repo: 'x/a', version: '1.0.0', tag: '1.0.0', installedAt: '' },
      b: { repo: 'x/b', version: '1.0.0', tag: '1.0.0', installedAt: '' },
    };
    const plugin = (id: string) => ({
      [`.obsidian/plugins/${id}/manifest.json`]: JSON.stringify({ id, name: id, version: '1.0.0' }),
      [`.obsidian/plugins/${id}/main.js`]: '',
    });
    const { manager } = setup(
      { ...plugin('a'), ...plugin('b'), [PLUGIN_SOURCES_FILE]: JSON.stringify(sources) },
      releases,
    );
    await manager.start();
    await manager.checkForUpdates();
    expect(releases.fetch).toHaveBeenCalledOnce();
  });

  it('uninstalls into the trash at once and restores everything on undo', async () => {
    const releases = source(release('1.0.0'));
    const { manager, vault } = setup({ [`${DIR}/data.json`]: '{"keep":true}' }, releases);
    await manager.start();
    await manager.install(await plan(releases), { enable: true });

    const result = await manager.uninstall('mycel-sample');
    expect(result.state).toBe('removed');
    expect(ribbon()).toBeNull();
    expect(vault.trashed).toContain(DIR);
    expect(manager.plugins()).toEqual([]);
    expect(JSON.parse(await vault.read('.obsidian/community-plugins.json'))).toEqual([]);
    expect(JSON.parse(await vault.read(PLUGIN_SOURCES_FILE))).toEqual({});

    if (result.state !== 'removed' || !result.restore) throw new Error('kein Rückgängig');
    await result.restore();
    expect(await vault.read(`${DIR}/data.json`)).toBe('{"keep":true}');
    expect(manager.plugins()[0]).toMatchObject({
      enabled: true,
      loaded: true,
      source: { repo: 'mycel/sample' },
    });
    expect(ribbon()).not.toBeNull();
  });
});

describe('CommunityPluginsTab: Installation', () => {
  async function openTab(releases: PluginReleaseSource, trusted = true) {
    const context = setup({}, releases, trusted);
    await context.manager.start();
    const confirmTrust = vi.fn(async () => true);
    context.workbench.settingTabs.add(
      new CommunityPluginsTab(context.workbench, context.manager, confirmTrust),
    );
    new SettingsModal(context.workbench).open('community-plugins');
    return { ...context, confirmTrust };
  }

  const input = () => document.querySelector<HTMLInputElement>('.mycel-plugin-install input')!;
  const installButton = () =>
    document.querySelector<HTMLButtonElement>('.mycel-plugin-install button')!;
  const prompt = () => document.querySelector<HTMLElement>('.mycel-install-prompt');
  const promptButton = (text: string) =>
    [...(prompt()?.querySelectorAll('button') ?? [])].find((el) => el.textContent === text)!;

  it('shows the plugin before installing and installs on confirmation', async () => {
    const { manager } = await openTab(source(release('1.0.0')));
    input().value = 'mycel/sample';
    installButton().click();
    await vi.waitFor(() => expect(prompt()).not.toBeNull());
    expect(prompt()!.textContent).toContain('github.com/mycel/sample, Release 1.0.0');
    expect(prompt()!.textContent).toContain('Code-Analyse');
    expect(document.activeElement?.textContent).toBe('Abbrechen');

    promptButton('Installieren').click();
    await vi.waitFor(() => expect(ribbon()).not.toBeNull());
    expect(manager.plugins()[0]?.enabled).toBe(true);
    await vi.waitFor(() => expect(input().value).toBe(''));
    expect(
      document.querySelector('.mycel-community-plugin[data-plugin-id="mycel-sample"]')?.textContent,
    ).toContain('Aus github.com/mycel/sample');
  });

  it('writes nothing when the prompt is cancelled', async () => {
    const { vault } = await openTab(source(release('1.0.0')));
    input().value = 'mycel/sample';
    installButton().click();
    await vi.waitFor(() => expect(prompt()).not.toBeNull());
    promptButton('Abbrechen').click();
    await vi.waitFor(() => expect(installButton().disabled).toBe(false));
    expect(await vault.stat(DIR)).toBeNull();
    expect(input().value).toBe('mycel/sample');
  });

  it('shows the error with the next step below the field', async () => {
    await openTab(source({ ok: false, error: { code: 'repo-not-found', repo: 'mycel/x' } }));
    input().value = 'mycel/x';
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() =>
      expect(document.querySelector('.mycel-plugin-install')?.textContent).toContain(
        'Prüfe die Schreibweise',
      ),
    );
    expect(prompt()).toBeNull();
  });

  it('asks for trust after installing in restricted mode', async () => {
    const { manager, confirmTrust } = await openTab(source(release('1.0.0')), false);
    input().value = 'mycel/sample';
    installButton().click();
    await vi.waitFor(() => expect(prompt()).not.toBeNull());
    expect(prompt()!.textContent).toContain('Plugins laden darf');
    promptButton('Installieren').click();
    await vi.waitFor(() => expect(ribbon()).not.toBeNull());
    expect(confirmTrust).toHaveBeenCalledOnce();
    expect(manager.restricted).toBe(false);
  });

  it('uninstalls from the row and offers undo', async () => {
    const releases = source(release('1.0.0'));
    const { manager } = await openTab(releases);
    await manager.install(await plan(releases), { enable: true });
    document
      .querySelector<HTMLElement>(
        '.mycel-community-plugin[data-plugin-id="mycel-sample"] .clickable-icon[aria-label="Deinstallieren"]',
      )!
      .click();
    await vi.waitFor(() => expect(manager.plugins()).toEqual([]));
    const undo = [...document.querySelectorAll<HTMLButtonElement>('.notice button')].find(
      (el) => el.textContent === 'Rückgängig',
    );
    expect(undo).toBeDefined();
    undo!.click();
    await vi.waitFor(() => expect(ribbon()).not.toBeNull());
  });
});

describe('confirmPluginInstall', () => {
  it('warns when the id belongs to a plugin from elsewhere and offers no enable switch', async () => {
    const releases = source(release('2.0.0'));
    const { workbench } = setup({}, releases);
    const base = await plan(releases);
    const replacing: PluginInstallPlan = { ...base, existing: { version: '1.0.0', repo: null } };
    const answer = confirmPluginInstall(workbench, replacing, { restricted: false });
    const promptEl = document.querySelector<HTMLElement>('.mycel-install-prompt')!;
    expect(promptEl.textContent).toContain('Herkunft unbekannt');
    expect(promptEl.querySelector('input[type="checkbox"]')).toBeNull();
    [...promptEl.querySelectorAll('button')]
      .find((el) => el.textContent === 'Installieren')!
      .click();
    await expect(answer).resolves.toEqual({ install: true, enable: false });
  });
});
