import { TestBed } from '@angular/core/testing';
import {
  UPDATE_CHANNELS,
  type UpdateInstallState,
  type UpdateOutcome,
  type UpdateState,
} from '@mycel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AboutSettingTab } from '../about/about-tab';
import { VAULT_BRIDGE, type VaultBridge } from '../session/vault-bridge';
import { AppUpdates, describeUpdateState } from './app-updates';

const URL = 'https://github.com/BitShiftDev/mycel/releases/tag/v0.1.0-beta.2';

const NEWER: UpdateState = {
  current: '0.1.0-beta.1',
  enabled: true,
  lastCheck: new Date(2026, 11, 16, 9, 5).getTime(),
  available: {
    version: '0.1.0-beta.2',
    tag: 'v0.1.0-beta.2',
    url: URL,
    prerelease: true,
    signature: 'valid',
    size: null,
  },
  rejected: null,
  notified: null,
  error: null,
  install: { phase: 'unavailable' },
};

/** Dieselbe Version, wo Mycel sie selbst laden kann. */
const DOWNLOADABLE: UpdateState = {
  ...NEWER,
  available: { ...NEWER.available!, size: 131_594_577 },
  install: { phase: 'idle', error: null },
};

/** Main-Prozess zum Nachbauen: hält den Stand und merkt sich die Aufrufe. */
function fakeMain(initial: UpdateState, outcome: UpdateOutcome | null = null) {
  let state = initial;
  let follow: (state: unknown) => void = () => undefined;
  const calls: [string, unknown][] = [];
  const invoke = vi.fn(async (channel: string, arg?: unknown) => {
    calls.push([channel, arg]);
    if (channel === UPDATE_CHANNELS.markNotified) state = { ...state, notified: arg as string };
    if (channel === UPDATE_CHANNELS.setEnabled) state = { ...state, enabled: arg as boolean };
    if (channel === UPDATE_CHANNELS.started) return outcome;
    if (channel === UPDATE_CHANNELS.download) push({ phase: 'checking' });
    if (channel === UPDATE_CHANNELS.cancelDownload) push({ phase: 'idle', error: null });
    if (channel === UPDATE_CHANNELS.installOnQuit) {
      push({ phase: 'ready', version: '0.1.0-beta.2', onQuit: true, installsAfterExit: false });
    }
    return state;
  });
  /** Neuer Stand, wie ihn der Main-Prozess von sich aus meldet. */
  const push = (install: UpdateInstallState) => {
    state = { ...state, install };
    follow(state);
  };
  const onUpdateChanged = (listener: typeof follow) => {
    follow = listener;
    return () => undefined;
  };
  const bridge = { invoke, onUpdateChanged } as unknown as VaultBridge;
  return { bridge, calls, state: () => state, push };
}

function setup(bridge: VaultBridge | null) {
  TestBed.configureTestingModule({ providers: [{ provide: VAULT_BRIDGE, useValue: bridge }] });
  return TestBed.inject(AppUpdates);
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('AppUpdates', () => {
  it('weist beim Start einmal je Version auf eine neue hin', async () => {
    const main = fakeMain(NEWER);
    const updates = setup(main.bridge);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    await updates.checkOnStart();
    expect(main.calls).toContainEqual([UPDATE_CHANNELS.check, { force: false }]);
    const notice = document.querySelector('.notice');
    expect(notice?.textContent).toContain(
      'Mycel 0.1.0-beta.2 ist erschienen. Du nutzt 0.1.0-beta.1.',
    );
    expect(main.state().notified).toBe('0.1.0-beta.2');
    // Myko schaut: ein Hinweis auf Neues.
    expect(notice?.querySelector('.mycel-mascot')?.getAttribute('data-pose')).toBe('schaut');

    notice?.querySelector<HTMLButtonElement>('.notice-action')?.click();
    expect(open).toHaveBeenCalledWith(URL, '_blank');

    await updates.checkOnStart();
    expect(document.querySelectorAll('.notice')).toHaveLength(0);
  });

  it('weist nicht auf eine abgelehnte Version hin, nennt sie aber in „Über Mycel“', async () => {
    const state: UpdateState = {
      ...NEWER,
      available: null,
      rejected: { version: '0.1.0-beta.2', reason: 'signature' },
    };
    await setup(fakeMain(state).bridge).checkOnStart();
    expect(document.querySelector('.notice')).toBeNull();
    expect(describeUpdateState(state)).toBe(
      'Version 0.1.0-beta.2 auf GitHub ist nicht echt oder beschädigt. Installiere sie nicht. Zuletzt gesucht am 16.12.2026 um 09:05 Uhr.',
    );
  });

  it('zeigt nichts, wenn Mycel aktuell ist', async () => {
    const updates = setup(fakeMain({ ...NEWER, available: null }).bridge);
    await updates.checkOnStart();
    expect(document.querySelector('.notice')).toBeNull();
  });

  it('liefert ohne Electron nichts', async () => {
    const updates = setup(null);
    await expect(updates.status()).resolves.toBeNull();
    await updates.checkOnStart();
    expect(document.querySelector('.notice')).toBeNull();
  });

  it('meldet einen gescheiterten Aufruf in der Konsole, nicht als Ausnahme', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bridge = { invoke: async () => Promise.reject(new Error('kein Kanal')) };
    const updates = setup(bridge as unknown as VaultBridge);
    await expect(updates.checkNow()).resolves.toBeNull();
    expect(error).toHaveBeenCalled();
  });
});

describe('Laden und Installieren', () => {
  const notices = () => [...document.querySelectorAll('.notice')].map((el) => el.textContent);
  const click = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('.notice-action')]
      .find((button) => button.textContent === label)
      ?.click();
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('lädt erst auf Klick und fragt danach, wann es neu startet', async () => {
    const main = fakeMain(DOWNLOADABLE);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await setup(main.bridge).checkOnStart();
    expect(main.calls.map(([channel]) => channel)).not.toContain(UPDATE_CHANNELS.download);

    // „Was ist neu“ ist keine Antwort: Der Hinweis bleibt für den Download stehen.
    click('Was ist neu');
    expect(open).toHaveBeenCalledWith(URL, '_blank');
    click('Herunterladen (125 MB)');
    await settle();
    expect(main.calls).toContainEqual([UPDATE_CHANNELS.download, undefined]);
    expect(notices()).toEqual([expect.stringContaining('Einstellungen → Über Mycel')]);

    main.push({ phase: 'ready', version: '0.1.0-beta.2', onQuit: false, installsAfterExit: false });
    main.push({ phase: 'ready', version: '0.1.0-beta.2', onQuit: false, installsAfterExit: false });
    expect(notices()).toEqual([expect.stringContaining('ist geladen und geprüft')]);
    click('Neu starten und aktualisieren');
    expect(main.calls.at(-1)?.[0]).toBe(UPDATE_CHANNELS.installNow);
  });

  it('meldet einen Fehler einmal und nicht nach einem Abbruch', async () => {
    const main = fakeMain(DOWNLOADABLE);
    setup(main.bridge);
    main.push({ phase: 'checking' });
    main.push({ phase: 'idle', error: null });
    expect(notices()).toEqual([]);
    main.push({ phase: 'checking' });
    main.push({ phase: 'idle', error: { code: 'forged' } });
    main.push({ phase: 'idle', error: { code: 'forged' } });
    expect(notices()).toEqual([
      'Das Update ist nicht echt oder beschädigt und wurde nicht installiert.',
    ]);
  });

  it('sagt nach dem Neustart, was aus dem Update geworden ist', async () => {
    const current: UpdateState = { ...DOWNLOADABLE, available: null };
    const updated = fakeMain(current, { kind: 'updated', version: '0.1.0-beta.2' });
    await setup(updated.bridge).checkOnStart();
    expect(notices()).toEqual([expect.stringContaining('ist jetzt auf Version 0.1.0-beta.2')]);
    document.body.replaceChildren();

    TestBed.resetTestingModule();
    const error = { code: 'disk-full', needed: 131_594_577 } as const;
    const failed = fakeMain(current, { kind: 'failed', version: '0.1.0-beta.2', error });
    await setup(failed.bridge).checkOnStart();
    expect(notices()).toEqual([expect.stringMatching(/bisherigen Version\..*125 MB/)]);
  });
});

describe('describeUpdateState', () => {
  it('nennt neue Version, Fehler und letzte Suche', () => {
    expect(describeUpdateState(NEWER)).toBe(
      'Version 0.1.0-beta.2 ist erschienen (Vorabversion); du nutzt 0.1.0-beta.1. Ihre Signatur ist gültig. Zuletzt gesucht am 16.12.2026 um 09:05 Uhr.',
    );
    expect(
      describeUpdateState({
        ...NEWER,
        available: { ...NEWER.available!, signature: 'missing' },
      }),
    ).toContain('Sie ist nicht signiert');
    expect(describeUpdateState({ ...NEWER, available: null })).toBe(
      'Mycel ist aktuell. Zuletzt gesucht am 16.12.2026 um 09:05 Uhr.',
    );
    expect(
      describeUpdateState({
        ...NEWER,
        available: null,
        lastCheck: null,
        error: { code: 'network', message: 'offline' },
      }),
    ).toContain('Bisher nicht gesucht.');
  });
});

describe('Tab „Über Mycel“', () => {
  function tab(main: ReturnType<typeof fakeMain>) {
    const updates = setup(main.bridge);
    const about = new AboutSettingTab(document.createElement('div'), {
      appInfo: async () => null,
      compatVersion: () => undefined,
      reportIssue: () => undefined,
      openUrl: () => undefined,
      updates,
    });
    document.body.append(about.containerEl);
    about.display();
    return about.containerEl;
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('zeigt den Stand, schaltet die Suche um und sucht auf Wunsch', async () => {
    const main = fakeMain(NEWER);
    const el = tab(main);
    await settle();
    expect(el.textContent).toContain('Version 0.1.0-beta.2 ist erschienen');
    expect(el.querySelector('.mycel-about-hero .mycel-mascot')?.getAttribute('data-pose')).toBe(
      'schaut',
    );
    const release = [...el.querySelectorAll('button')].find(
      (b) => b.textContent === 'Release ansehen',
    );
    expect(release?.hidden).toBe(false);

    const toggle = el.querySelector<HTMLElement>('[role="switch"]');
    expect(toggle?.getAttribute('aria-checked')).toBe('true');
    toggle?.click();
    await settle();
    expect(main.calls).toContainEqual([UPDATE_CHANNELS.setEnabled, false]);

    const check = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Jetzt suchen');
    check?.click();
    expect(check?.textContent).toBe('Sucht …');
    await settle();
    expect(main.calls).toContainEqual([UPDATE_CHANNELS.check, { force: true }]);
    expect(check?.textContent).toBe('Jetzt suchen');
  });

  it('zeigt Fortschritt und jeweils nur die passenden Knöpfe', async () => {
    const main = fakeMain(DOWNLOADABLE);
    const el = tab(main);
    await settle();
    const row = el.querySelector('.mycel-update-progress')!.closest('.setting-item')!;
    const buttons = () =>
      [...row.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent);
    const click = (label: string) => {
      const button = [...row.querySelectorAll('button')].find((b) => b.textContent === label);
      button?.focus();
      button?.click();
    };
    const progress = row.querySelector<HTMLElement>('[role="progressbar"]')!;
    expect(buttons()).toEqual(['Was ist neu', 'Jetzt suchen', 'Herunterladen (125 MB)']);

    click('Herunterladen (125 MB)');
    await settle();
    expect(buttons()).toEqual(['Abbrechen']);
    expect(document.activeElement?.textContent).toBe('Abbrechen');
    expect(progress.hidden).toBe(true);

    main.push({
      phase: 'downloading',
      version: '0.1.0-beta.2',
      received: 65_797_288,
      total: 131_594_577,
    });
    expect(row.textContent).toContain('62 von 125 MB');
    expect(progress.hidden).toBe(false);
    expect(progress.getAttribute('aria-valuenow')).toBe('49');

    click('Abbrechen');
    await settle();
    expect(main.calls).toContainEqual([UPDATE_CHANNELS.cancelDownload, undefined]);
    expect(progress.hidden).toBe(true);

    main.push({ phase: 'ready', version: '0.1.0-beta.2', onQuit: false, installsAfterExit: false });
    expect(buttons()).toEqual(['Beim Beenden aktualisieren', 'Neu starten und aktualisieren']);
    click('Beim Beenden aktualisieren');
    await settle();
    expect(buttons()).toEqual(['Neu starten und aktualisieren']);
    expect(row.textContent).toContain('installiert sie beim Beenden');
    expect(row.textContent).not.toContain('ein paar Minuten');

    // Unter Windows arbeitet danach ein Installer ohne Fenster.
    main.push({
      phase: 'ready',
      version: '0.1.0-beta.2',
      onQuit: true,
      installsAfterExit: true,
    });
    expect(row.textContent).toContain('ein paar Minuten');
  });

  it('sagt ohne Electron, dass es die Suche nur in der App gibt', async () => {
    const updates = setup(null);
    const about = new AboutSettingTab(document.createElement('div'), {
      appInfo: async () => null,
      compatVersion: () => undefined,
      reportIssue: () => undefined,
      openUrl: () => undefined,
      updates,
    });
    about.display();
    await settle();
    expect(about.containerEl.textContent).toContain('Nur in der Desktop-App verfügbar.');
    expect(
      about.containerEl.querySelector('.mycel-about-hero .mycel-mascot')?.getAttribute('data-pose'),
    ).toBe('ruhig');
    expect(about.containerEl.querySelector('[role="switch"]')).toBeNull();
  });
});
