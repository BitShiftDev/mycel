import type { EnvironmentInjector } from '@angular/core';
import {
  DisposableGroup,
  MARKDOWN_VIEW_TYPE,
  MarkdownView,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import {
  SYNC_CHANNELS,
  SYNC_INFO_CHANNELS,
  offlineMessage,
  SYNC_SETUP_CHANNELS,
  staleLockMessage,
  WorkspaceLayout,
  type SyncPrepared,
  type SyncProbe,
  type SyncSetupStatus,
  type SyncStatistics,
} from '@mycel/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFLICTS_VIEW_TYPE } from './show-conflicts';
import { SYNC_AUTOMATIC_KEY, SYNC_CONSENT_KEY } from './sync-consent';
import { SYNC_HISTORY_KEY } from './sync-history';
import { SYNC_COMMAND, SYNC_SETUP_COMMAND, syncPlugin } from './sync-plugin';
import { SYNC_PREFERENCES_KEY } from './sync-preferences';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

beforeEach(() => localStorage.clear());

afterEach(async () => {
  await syncPlugin.onClose?.();
  document.body.replaceChildren();
  localStorage.clear();
  vi.restoreAllMocks();
});

const NOTHING: SyncPrepared = { saved: 0, conflicts: [], kept: [], skipped: [] };

async function setup(files: Record<string, string>, prepare: () => Promise<SyncPrepared>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const calls: string[] = [];
  const steps: unknown[] = [];
  const progress = vi.fn();
  const target = { address: 'https://example.org/notizen.git', branch: 'main' };
  const infoState = {
    device: 'Laptop',
    calls: [] as string[],
    placeError: null as Error | null,
    statistics: {
      files: 1234,
      bytes: 310_000_000,
      historyBytes: 5_400_000,
      pending: 2,
      skipped: [{ path: 'Film.mp4', reason: 'size' }],
      devices: [
        { name: 'Laptop', lastChange: Date.now(), recentChanges: 3 },
        { name: 'Handy', lastChange: new Date(2020, 0, 2, 3, 4).getTime(), recentChanges: 0 },
      ],
    } as SyncStatistics,
  };
  const setupState = {
    status: {
      repository: '.git/HEAD' in files ? 'linked' : 'none',
      usesGitHubLogin: false,
      isSignedIn: false,
    } as SyncSetupStatus,
    probes: [] as (SyncProbe | Error)[],
    finishLogin: async () => true,
    calls: [] as string[],
  };
  const invokeSetup = async (channel: string, address: unknown): Promise<unknown> => {
    const step = channel.replace('mycel:sync-setup:', '');
    if (step !== 'status') setupState.calls.push(step);
    switch (channel) {
      case SYNC_SETUP_CHANNELS.status:
        return setupState.status;
      case SYNC_SETUP_CHANNELS.probe: {
        const probe = setupState.probes.shift()!;
        if (probe instanceof Error) throw probe;
        return probe;
      }
      case SYNC_SETUP_CHANNELS.connect:
        target.address = address as string;
        setupState.status = { ...setupState.status, repository: 'linked' };
        return undefined;
      case SYNC_SETUP_CHANNELS.startLogin:
        return { userCode: 'WDJB-MJHT', verificationUrl: 'https://github.com/login/device' };
      case SYNC_SETUP_CHANNELS.finishLogin:
        return setupState.finishLogin();
      default:
        return undefined;
    }
  };
  const invoke = async (channel: string, options?: unknown): Promise<unknown> => {
    if (channel.startsWith('mycel:sync-setup:')) return invokeSetup(channel, options);
    if (channel.startsWith('mycel:sync-info:')) {
      infoState.calls.push(channel.replace('mycel:sync-info:', ''));
      if (channel === SYNC_INFO_CHANNELS.statistics) return infoState.statistics;
      if (channel === SYNC_INFO_CHANNELS.setDevice) return (infoState.device = options as string);
      if (infoState.placeError) throw infoState.placeError;
      return { target: { ...target }, device: infoState.device };
    }
    if (channel === SYNC_CHANNELS.prepare) steps.push(options);
    calls.push(channel.replace('mycel:sync:', ''));
    if (channel === SYNC_CHANNELS.target) return target;
    if (channel === SYNC_CHANNELS.prepare) return prepare();
    if (channel === SYNC_CHANNELS.apply) return { changes: [], conflicts: [] };
    return 'published';
  };
  const ribbonEl = document.createElement('div');
  const statusBarEl = document.createElement('div');
  const workbench = new Workbench({ document, vault: adapter, ribbonEl, statusBarEl });
  workbench.views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault));
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const disposables = new DisposableGroup();
  syncPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache: new MetadataCache(vault, { parser: { parse: async () => ({}) } }),
    search: null,
    injector: {
      get: () => ({ invoke, reportCloseProgress: progress }),
    } as unknown as EnvironmentInjector,
    disposables,
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  await syncPlugin.onLayoutReady?.(workspace);
  await new Promise((resolve) => setTimeout(resolve));
  return {
    adapter,
    vault,
    calls,
    steps,
    progress,
    disposables,
    target,
    setupState,
    infoState,
    workbench,
    workspace,
    button: () => ribbonEl.querySelector<HTMLElement>('[aria-label="Synchronisieren"]'),
    status: () => statusBarEl.querySelector<HTMLElement>('.plugin-sync'),
  };
}

const notices = () => [...document.querySelectorAll('.notice')].map((el) => el.textContent ?? '');
/** Der Nutzer hat das Ziel schon bestätigt und den automatischen Sync eingeschaltet. */
function enableAutomatic() {
  localStorage.setItem(
    SYNC_CONSENT_KEY,
    JSON.stringify({ '/test': 'https://example.org/notizen.git main' }),
  );
  localStorage.setItem(SYNC_AUTOMATIC_KEY, JSON.stringify({ '/test': true }));
}

const confirmButton = () => document.querySelector<HTMLButtonElement>('.modal .mod-cta');

describe('syncPlugin', () => {
  it('fragt beim ersten Mal und nach einem neuen Ziel, wohin der Vault geht', async () => {
    const { button, status, calls, target } = await setup({ '.git/HEAD': '' }, async () => NOTHING);
    button()!.click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    expect(document.querySelector('.modal')?.textContent).toContain(target.address);
    expect(calls).toEqual(['target']);
    confirmButton()!.click();
    await vi.waitFor(() => expect(status()!.textContent).toMatch(/^Synchronisiert um /));
    expect(calls).toEqual(['target', 'prepare', 'apply', 'publish']);
    expect(notices()[0]).toBe('Alles ist auf dem neuesten Stand.');
    // Nach dem ersten Mal bietet Mycel den automatischen Sync an, aber nur dann.
    expect(notices()[1]).toContain('künftig von selbst');
    document.querySelector<HTMLButtonElement>('.notice-action.mod-secondary')!.click();

    status()!.click();
    await vi.waitFor(() => expect(calls).toHaveLength(8));
    expect(confirmButton()).toBeNull();

    target.address = 'https://anderswo.example/x.git';
    await vi.waitFor(() => {
      button()!.click();
      expect(confirmButton()).not.toBeNull();
    });
    expect(calls.at(-1)).toBe('target');
  });

  it('speichert offene Notizen vorher und meldet Konflikte dauerhaft', async () => {
    let saved = '';
    const context = await setup(
      { '.git/HEAD': '', 'Notiz.md': 'A', 'Kopie.md': '' },
      async (): Promise<SyncPrepared> => {
        saved = await context.adapter.read('Notiz.md');
        return {
          saved: 1,
          conflicts: [{ path: 'Notiz.md', copy: 'Kopie.md' }],
          kept: ['Weg.md'],
          skipped: [{ path: 'Film.mp4', reason: 'size' }],
        };
      },
    );
    const leaf = await context.workspace.openFile('Notiz.md');
    (leaf.view as MarkdownView).editorView.dispatch({ changes: { from: 1, insert: 'B' } });
    context.workbench.commands.execute(SYNC_COMMAND);
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    confirmButton()!.click();
    await vi.waitFor(() => expect(notices()).toHaveLength(5));
    expect(saved).toBe('AB');
    expect(notices()[0]).toBe('Synchronisiert: 1 Datei hochgeladen.');
    expect(notices()[1]).toContain('daneben als „Kopie“');
    expect(notices()[2]).toContain('„Weg“');
    expect(notices()[3]).toContain('„Film.mp4“');
    const show = vi.fn();
    vi.spyOn(context.workspace, 'getLeaf').mockReturnValue({ setViewState: show } as never);
    vi.spyOn(context.workspace, 'revealLeaf').mockReturnValue();
    vi.spyOn(context.workspace, 'setActiveLeaf').mockReturnValue();
    document.querySelector<HTMLButtonElement>('.notice-action')!.click();
    expect(show).toHaveBeenCalledWith({ type: CONFLICTS_VIEW_TYPE, state: { path: 'Kopie.md' } });
  });

  it('zeigt einen Fehler in Klartext und lässt es erneut versuchen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let isOffline = true;
    const { button, status } = await setup({ '.git/HEAD': '' }, async () => {
      if (isOffline) {
        throw new Error(
          "Error invoking remote method 'mycel:sync:prepare': GitError: Der Server ist nicht erreichbar.",
        );
      }
      return NOTHING;
    });
    button()!.click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    confirmButton()!.click();
    await vi.waitFor(() => expect(status()!.textContent).toBe('Nicht synchronisiert'));
    expect(notices()).toEqual([
      'Synchronisieren ist gescheitert. Der Server ist nicht erreichbar.',
    ]);
    isOffline = false;
    status()!.click();
    await vi.waitFor(() => expect(status()!.textContent).toMatch(/^Synchronisiert um /));
  });

  it('bietet bei einer alten Sperre an, sie zu entfernen, und gleicht danach ab', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    enableAutomatic();
    let isLocked = true;
    const { status, calls } = await setup({ '.git/HEAD': '' }, async () => {
      if (isLocked) throw new Error(`Error invoking remote method: ${staleLockMessage()}`);
      return NOTHING;
    });
    await vi.waitFor(() => expect(notices()).toHaveLength(1));
    const action = document.querySelector<HTMLButtonElement>('.notice-action')!;
    expect(action.textContent).toBe('Sperre entfernen');
    isLocked = false;
    calls.length = 0;
    action.click();
    await vi.waitFor(() => expect(status()!.textContent).toMatch(/^Synchronisiert um /));
    expect(calls).toEqual(['unlock', 'target', 'prepare', 'apply', 'publish']);
  });

  it('zeigt ohne Git-Repository keinen Knopf', async () => {
    const { button, status, calls } = await setup({ 'Notiz.md': '' }, async () => NOTHING);
    expect(button()).toBeNull();
    expect(status()).toBeNull();
    expect(calls).toEqual([]);
  });

  it('gleicht eingeschaltet beim Öffnen ab, ohne Hinweis und ohne Anmeldefenster', async () => {
    enableAutomatic();
    const { status, steps, vault } = await setup(
      { '.git/HEAD': '', 'A.md': '' },
      async () => NOTHING,
    );
    await vi.waitFor(() => expect(status()!.textContent).toMatch(/^Synchronisiert um /));
    expect(steps).toEqual([{ isUnattended: true }]);
    expect(notices()).toEqual([]);
    await vault.modify(vault.getFile('A.md')!, 'neu');
    expect(status()!.textContent).toBe('Änderungen offen');
  });

  it('lädt von selbst nie an ein neues Ziel hoch', async () => {
    enableAutomatic();
    localStorage.setItem(SYNC_CONSENT_KEY, JSON.stringify({ '/test': 'https://alt.example main' }));
    const { status, calls } = await setup({ '.git/HEAD': '' }, async () => NOTHING);
    await vi.waitFor(() => expect(status()!.textContent).toBe('Sync angehalten'));
    expect(calls).toEqual(['target']);
    expect(confirmButton()).toBeNull();
    status()!.click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    confirmButton()!.click();
    await vi.waitFor(() => expect(status()!.textContent).toMatch(/^Synchronisiert um /));
  });

  it('meldet fehlendes Netz nur in der Statusleiste, andere Fehler einmal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    enableAutomatic();
    let message = offlineMessage();
    const { status, calls } = await setup({ '.git/HEAD': '' }, async () => {
      throw new Error(`Error invoking remote method 'x': GitError: ${message}`);
    });
    await vi.waitFor(() => expect(status()!.textContent).toBe('Offline'));
    expect(notices()).toEqual([]);
    message = 'Der Server hat die Anmeldung abgelehnt.';
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(status()!.textContent).toBe('Nicht synchronisiert'));
    expect(notices()).toHaveLength(1);
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(calls).toHaveLength(6));
    await new Promise((resolve) => setTimeout(resolve));
    expect(notices()).toHaveLength(1);
  });

  it('zählt fremde Änderungen nicht als eigene und lädt beim Schließen nur eigene hoch', async () => {
    enableAutomatic();
    const context = await setup({ '.git/HEAD': '', 'A.md': '' }, async () => NOTHING);
    await vi.waitFor(() => expect(context.status()!.textContent).toMatch(/^Synchronisiert um /));
    await syncPlugin.onQuit?.();
    expect(context.steps).toHaveLength(1);
    expect(context.progress).not.toHaveBeenCalled();
  });

  it('wartet beim Schließen auf den Upload, und „Nicht warten“ bricht das ab', async () => {
    enableAutomatic();
    let finish: () => void = () => undefined;
    let isFirst = true;
    const context = await setup({ '.git/HEAD': '', 'A.md': '' }, async () => {
      if (!isFirst) await new Promise<void>((resolve) => (finish = resolve));
      isFirst = false;
      return NOTHING;
    });
    await vi.waitFor(() => expect(context.status()!.textContent).toMatch(/^Synchronisiert um /));
    await context.vault.modify(context.vault.getFile('A.md')!, 'neu');
    const quit = Promise.resolve(syncPlugin.onQuit?.());
    await vi.waitFor(() => expect(context.steps).toHaveLength(2));
    expect(context.progress).toHaveBeenCalled();
    await vi.waitFor(() => expect(document.querySelector('.modal')).not.toBeNull());
    [...document.querySelectorAll<HTMLButtonElement>('.modal button')]
      .find((button) => button.textContent === 'Nicht warten')!
      .click();
    await quit;
    expect(document.querySelector('.modal')).toBeNull();
    finish();
    await new Promise((resolve) => setTimeout(resolve));
    expect(context.calls.at(-1)).toBe('prepare');
    // `onClose` danach versucht es nicht noch einmal.
    await syncPlugin.onClose?.();
    expect(context.steps).toHaveLength(2);
  });

  it('schaltet in den Einstellungen um und fragt dabei nach dem Ziel', async () => {
    const { workbench, calls } = await setup({ '.git/HEAD': '' }, async () => NOTHING);
    const tab = workbench.settingTabs.list().find(({ id }) => id === 'sync')!;
    tab.display();
    const toggle = () => tab.containerEl.querySelector<HTMLElement>('[role="switch"]')!;
    await vi.waitFor(() => expect(toggle()).not.toBeNull());
    toggle().click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    document.querySelector<HTMLButtonElement>('.modal button:not(.mod-cta)')!.click();
    await vi.waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('false'));
    expect(localStorage.getItem(SYNC_AUTOMATIC_KEY)).toBeNull();

    toggle().click();
    await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
    confirmButton()!.click();
    await vi.waitFor(() => expect(calls).toContain('publish'));
    expect(localStorage.getItem(SYNC_AUTOMATIC_KEY)).toContain('true');
    toggle().click();
    await vi.waitFor(() => expect(localStorage.getItem(SYNC_AUTOMATIC_KEY)).toContain('false'));
  });

  describe('Stand und Statistik in den Einstellungen', () => {
    const openTab = async (context: Awaited<ReturnType<typeof setup>>) => {
      const tab = context.workbench.settingTabs.list().find(({ id }) => id === 'sync')!;
      document.body.append(tab.containerEl);
      await tab.display();
      await vi.waitFor(() => expect(tab.containerEl.textContent).toContain('Statistik'));
      return tab.containerEl;
    };

    it('liest vor der Zustimmung nur das Ziel und zeigt nach dem Abgleich alles', async () => {
      const context = await setup({ '.git/HEAD': '' }, async () => ({ ...NOTHING, saved: 2 }));
      const el = await openTab(context);
      expect(context.infoState.calls).toEqual(['place']);
      expect(el.textContent).toContain('Noch nicht synchronisiert');
      expect(el.textContent).toContain(
        'https://example.org/notizen.git, Branch „main“. Dieses Ziel',
      );

      el.querySelector<HTMLButtonElement>('button.mod-cta')!.click();
      await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
      confirmButton()!.click();
      await vi.waitFor(() => expect(el.textContent).toContain('1.234 Dateien, 310 MB'));
      expect(el.textContent).toContain('Zuletzt synchronisiert: heute');
      expect(el.textContent).toContain('2 Dateien hochgeladen.');
      expect(el.textContent).toContain('2 Dateien noch nicht hochgeladen');
      expect(el.textContent).toContain('„Film.mp4“');
      expect(el.textContent).toContain('Laptop (dieses Gerät)');
      expect(el.textContent).toContain('02.01.2020, 03:04');
      expect(el.textContent).not.toContain('noch nicht bestätigt');
    });

    it('nennt oben, was den Abgleich verhindert, und sperrt solange den Knopf', async () => {
      const context = await setup({ '.git/HEAD': '' }, async () => NOTHING);
      context.infoState.placeError = new Error('Im Repository ist gerade kein Branch aktiv.');
      const tab = context.workbench.settingTabs.list().find(({ id }) => id === 'sync')!;
      await tab.display();
      const el = tab.containerEl;
      const button = () => el.querySelector<HTMLButtonElement>('button.mod-cta')!;
      await vi.waitFor(() => expect(button()?.getAttribute('aria-disabled')).toBe('true'));
      const [first] = el.querySelectorAll('.setting-item');
      expect(first?.textContent).toContain('Im Repository ist gerade kein Branch aktiv.');
      button().click();
      expect(context.calls).toEqual([]);

      context.infoState.placeError = null;
      [...el.querySelectorAll('button')].find((b) => b.textContent === 'Erneut prüfen')!.click();
      await vi.waitFor(() => expect(button()?.getAttribute('aria-disabled')).toBe('false'));
      expect(el.textContent).toContain('Noch nicht synchronisiert');
    });

    it('hält auch gescheiterte Abgleiche im Verlauf fest', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      enableAutomatic();
      const context = await setup({ '.git/HEAD': '' }, async () => {
        throw new Error("Error invoking remote method 'x': GitError: Die Anmeldung fehlt.");
      });
      await vi.waitFor(() => expect(localStorage.getItem(SYNC_HISTORY_KEY)).not.toBeNull());
      const el = await openTab(context);
      expect(el.textContent).toContain('Zuletzt gescheitert: heute');
      expect(el.textContent).toContain('Die Anmeldung fehlt. Automatisch.');
    });

    it('merkt sich Abstände, Beenden und den Namen des Geräts', async () => {
      enableAutomatic();
      const context = await setup({ '.git/HEAD': '', 'A.md': '' }, async () => NOTHING);
      await vi.waitFor(() => expect(context.status()!.textContent).toMatch(/^Synchronisiert um /));
      const el = await openTab(context);
      const control = <T extends HTMLElement>(label: string) =>
        el.querySelector<T>(`[aria-label="${label}"]`)!;
      const gap = control<HTMLSelectElement>('Abstand während der Arbeit');
      expect(gap.value).toBe('10');
      gap.value = '60';
      gap.dispatchEvent(new Event('change'));
      const idle = control<HTMLSelectElement>('Nach fremden Änderungen sehen');
      idle.value = '0';
      idle.dispatchEvent(new Event('change'));
      control('Vor dem Beenden hochladen').click();
      expect(JSON.parse(localStorage.getItem(SYNC_PREFERENCES_KEY)!)).toEqual({
        '/test': { gap: 60, idle: 0, onQuit: false },
      });
      await vi.waitFor(() => expect(control('Name dieses Geräts')).not.toBeNull());
      const device = control<HTMLInputElement>('Name dieses Geräts');
      device.value = 'Büro';
      device.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(context.infoState.device).toBe('Büro'));

      // Ausgeschaltet hält der Upload das Beenden nicht auf.
      await context.vault.modify(context.vault.getFile('A.md')!, 'neu');
      await syncPlugin.onQuit?.();
      expect(context.steps).toHaveLength(1);
    });
  });

  describe('Vault verbinden', () => {
    const address = 'https://github.com/name/notizen.git';
    const modal = () => document.querySelector<HTMLElement>('.mycel-sync-setup');
    const click = (label: string) =>
      [...modal()!.querySelectorAll('button')].find((el) => el.textContent === label)!.click();
    const title = () => modal()?.querySelector('.modal-title')?.textContent;
    const open = async (probes: (SyncProbe | Error)[]) => {
      const context = await setup({ 'Notiz.md': '' }, async () => NOTHING);
      context.setupState.probes = probes;
      context.workbench.commands.execute(SYNC_SETUP_COMMAND);
      await vi.waitFor(() => expect(modal()).not.toBeNull());
      return context;
    };

    it('meldet Fehler im Dialog, verbindet und zeigt danach Knopf und Stand', async () => {
      const { button, status, calls, setupState } = await open([
        new Error("Error invoking remote method 'x': Error: Die Adresse fehlt."),
        { status: 'ready', address, branch: null },
      ]);
      click('Weiter');
      await vi.waitFor(() =>
        expect(modal()!.querySelector('[role="alert"]')!.textContent).toBe('Die Adresse fehlt.'),
      );
      click('Weiter');
      await vi.waitFor(() => expect(title()).toBe('Vault hochladen?'));
      expect(modal()!.textContent).toContain(address);
      expect(button()).toBeNull();
      expect(setupState.calls).toEqual(['probe', 'probe']);
      click('Verbinden und synchronisieren');
      await vi.waitFor(() => expect(status()?.textContent).toMatch(/^Synchronisiert um /));
      expect(button()).not.toBeNull();
      // Der Assistent hat das Ziel gezeigt; dieselbe Frage kommt nicht noch einmal.
      expect(modal()).toBeNull();
      expect(confirmButton()).toBeNull();
      expect(calls).toEqual(['target', 'target', 'prepare', 'apply', 'publish']);
      expect(notices()[1]).toContain('künftig von selbst');
    });

    it('führt über Anmeldung und Freigabe bei GitHub', async () => {
      const browse = vi.spyOn(window, 'open').mockReturnValue(null);
      const grantUrl = 'https://github.com/apps/mycel/installations/new';
      const context = await open([
        { status: 'login' },
        { status: 'access', repo: 'name/notizen', grantUrl },
        { status: 'ready', address, branch: 'main' },
      ]);
      let confirm: (value: boolean) => void = () => undefined;
      context.setupState.finishLogin = () => new Promise((resolve) => (confirm = resolve));
      click('Weiter');
      await vi.waitFor(() => expect(modal()!.textContent).toContain('WDJB-MJHT'));
      click('Code kopieren und GitHub öffnen');
      await vi.waitFor(() =>
        expect(browse.mock.lastCall?.[0]).toBe('https://github.com/login/device'),
      );
      confirm(true);
      await vi.waitFor(() => expect(title()).toBe('Zugriff freigeben'));
      click('Auf GitHub freigeben');
      expect(browse.mock.lastCall?.[0]).toBe(grantUrl);
      click('Erneut prüfen');
      await vi.waitFor(() => expect(title()).toBe('Vault zusammenführen?'));
      expect(context.setupState.calls).not.toContain('connect');
    });

    it('bricht mit dem Dialog auch die Anmeldung ab und ändert nichts', async () => {
      const { button, setupState } = await open([{ status: 'login' }]);
      let confirm: (value: boolean) => void = () => undefined;
      setupState.finishLogin = () => new Promise((resolve) => (confirm = resolve));
      click('Weiter');
      await vi.waitFor(() => expect(modal()!.textContent).toContain('WDJB-MJHT'));
      click('Abbrechen');
      await vi.waitFor(() => expect(setupState.calls.at(-1)).toBe('cancel-login'));
      confirm(false);
      await new Promise((resolve) => setTimeout(resolve));
      expect(modal()).toBeNull();
      expect(button()).toBeNull();
      expect(setupState.calls).not.toContain('connect');
    });

    it('bietet in den Einstellungen Verbinden, Anmelden und Abmelden an', async () => {
      const { workbench, setupState } = await setup({}, async () => NOTHING);
      const tab = workbench.settingTabs.list().find(({ id }) => id === 'sync')!;
      // Stand und Ziel haben eigene Knöpfe; hier zählen nur Verbinden und Anmeldung.
      const buttons = () =>
        [...tab.containerEl.querySelectorAll('button')].filter((b) =>
          /^(?:Verbinden|Anmelden|Abmelden)/.test(b.textContent),
        );
      const labels = () => buttons().map((b) => b.textContent);
      tab.display();
      await vi.waitFor(() => expect(labels()).toEqual(['Verbinden …']));
      setupState.status = { repository: 'linked', usesGitHubLogin: true, isSignedIn: false };
      tab.display();
      await vi.waitFor(() => expect(labels()).toEqual(['Anmelden …']));
      buttons()[0]!.click();
      setupState.status = { ...setupState.status, isSignedIn: true };
      await vi.waitFor(() => expect(labels()).toEqual(['Abmelden']));
      expect(modal()).toBeNull();
      buttons()[0]!.click();
      await vi.waitFor(() => expect(setupState.calls.at(-1)).toBe('logout'));
    });
  });
});
