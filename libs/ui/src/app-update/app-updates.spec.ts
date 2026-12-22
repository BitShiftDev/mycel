import { TestBed } from '@angular/core/testing';
import { UPDATE_CHANNELS, type UpdateState } from '@mycel/core';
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
  },
  rejected: null,
  notified: null,
  error: null,
};

/** Main-Prozess zum Nachbauen: hält den Stand und merkt sich die Aufrufe. */
function fakeMain(initial: UpdateState) {
  let state = initial;
  const calls: [string, unknown][] = [];
  const invoke = vi.fn(async (channel: string, arg?: unknown) => {
    calls.push([channel, arg]);
    if (channel === UPDATE_CHANNELS.markNotified) state = { ...state, notified: arg as string };
    if (channel === UPDATE_CHANNELS.setEnabled) state = { ...state, enabled: arg as boolean };
    return state;
  });
  const bridge = { invoke } as unknown as VaultBridge;
  return { bridge, calls, state: () => state };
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
    expect(main.calls[0]).toEqual([UPDATE_CHANNELS.check, { force: false }]);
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
    const about = new AboutSettingTab(document, {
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

  it('sagt ohne Electron, dass es die Suche nur in der App gibt', async () => {
    const updates = setup(null);
    const about = new AboutSettingTab(document, {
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
