import { describe, expect, it } from 'vitest';
import {
  canDownloadUpdate,
  compareVersions,
  describeUpdateCheckError,
  isProjectReleasePage,
  isUpdateCheckDue,
  parseReleaseList,
  parseUpdateState,
  parseVersion,
  pickAvailableUpdate,
  shouldNotifyUpdate,
  UPDATE_CHECK_INTERVAL_MS,
  type ReleaseListEntry,
  type UpdateState,
} from './app-update';

const page = (tag: string) => `https://github.com/BitShiftDev/mycel/releases/tag/${tag}`;

function release(tag: string, extra: Partial<ReleaseListEntry> = {}): ReleaseListEntry {
  return { tag, url: page(tag), prerelease: tag.includes('-'), draft: false, assets: [], ...extra };
}

describe('parseVersion', () => {
  it('liest Versionen mit und ohne v, mit Vorabteil und Build', () => {
    expect(parseVersion('v0.1.0-beta.2')).toEqual({
      major: 0,
      minor: 1,
      patch: 0,
      pre: ['beta', 2],
    });
    expect(parseVersion('1.2.3+build.7')).toEqual({ major: 1, minor: 2, patch: 3, pre: [] });
  });

  it('lehnt anderes ab', () => {
    expect(parseVersion('1.2')).toBeNull();
    expect(parseVersion('nightly')).toBeNull();
    expect(parseVersion('01.2.3')).toBeNull();
  });
});

describe('compareVersions', () => {
  it('ordnet nach Semantic Versioning', () => {
    const ordered = [
      '0.1.0-alpha',
      '0.1.0-alpha.1',
      '0.1.0-alpha.beta',
      '0.1.0-beta',
      '0.1.0-beta.2',
      '0.1.0-beta.11',
      '0.1.0-rc.1',
      '0.1.0',
      '0.1.1',
      '0.2.0',
      '1.0.0',
    ];
    for (let index = 1; index < ordered.length; index++) {
      expect(compareVersions(ordered[index - 1]!, ordered[index]!)).toBeLessThan(0);
      expect(compareVersions(ordered[index]!, ordered[index - 1]!)).toBeGreaterThan(0);
    }
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0);
  });

  it('stellt Unlesbares hinten an', () => {
    expect(compareVersions('kaputt', '0.0.1')).toBeLessThan(0);
    expect(compareVersions('kaputt', 'auch')).toBe(0);
  });
});

describe('isProjectReleasePage', () => {
  it('nimmt nur Seiten unter den Releases des Projekts', () => {
    expect(isProjectReleasePage(page('v0.1.0'))).toBe(true);
    expect(isProjectReleasePage('https://github.com/bitshiftdev/Mycel/releases/tag/v1')).toBe(true);
    expect(isProjectReleasePage('http://github.com/BitShiftDev/mycel/releases/tag/v1')).toBe(false);
    expect(isProjectReleasePage('https://github.com/fremd/mycel/releases/tag/v1')).toBe(false);
    expect(isProjectReleasePage('https://github.com.example/BitShiftDev/mycel/releases/')).toBe(
      false,
    );
    expect(isProjectReleasePage('https://x@github.com/BitShiftDev/mycel/releases/tag/v1')).toBe(
      false,
    );
    expect(isProjectReleasePage('https://github.com/BitShiftDev/mycel/issues')).toBe(false);
    expect(isProjectReleasePage('kein Link')).toBe(false);
  });
});

describe('parseReleaseList', () => {
  it('kürzt die Antwort der API und übergeht kaputte Einträge', () => {
    expect(
      parseReleaseList([
        {
          tag_name: 'v0.2.0',
          html_url: page('v0.2.0'),
          prerelease: false,
          draft: false,
          assets: [{ name: 'mycel-update.json' }, { size: 3 }, null],
        },
        { tag_name: 'v0.3.0-beta.1', html_url: page('v0.3.0-beta.1'), prerelease: true },
        { html_url: page('x') },
        null,
      ]),
    ).toEqual([release('v0.2.0', { assets: ['mycel-update.json'] }), release('v0.3.0-beta.1')]);
    expect(() => parseReleaseList({ message: 'Not Found' })).toThrow();
  });
});

describe('pickAvailableUpdate', () => {
  it('nimmt in einer Beta die neueste Version samt Vorabversionen', () => {
    const update = pickAvailableUpdate('0.1.0-beta.1', [
      release('v0.1.0-beta.1'),
      release('v0.1.0-beta.3'),
      release('v0.1.0-beta.2'),
    ]);
    expect(update).toEqual({
      version: '0.1.0-beta.3',
      tag: 'v0.1.0-beta.3',
      url: page('v0.1.0-beta.3'),
      prerelease: true,
      assets: [],
    });
  });

  it('weist eine Beta auf die stabile Version hin', () => {
    expect(pickAvailableUpdate('0.1.0-beta.4', [release('v0.1.0')])?.version).toBe('0.1.0');
  });

  it('übergeht Vorabversionen, wenn die laufende stabil ist', () => {
    expect(
      pickAvailableUpdate('0.1.0', [
        release('v0.2.0-beta.1'),
        release('v0.1.1', { prerelease: true }),
      ]),
    ).toBeNull();
    expect(pickAvailableUpdate('0.1.0', [release('v0.1.1')])?.version).toBe('0.1.1');
  });

  it('übergeht Entwürfe, ältere Versionen, fremde Seiten und Tags ohne Version', () => {
    expect(
      pickAvailableUpdate('0.1.0-beta.2', [
        release('v0.2.0', { draft: true }),
        release('v0.1.0-beta.1'),
        release('v0.1.0-beta.2'),
        release('v0.3.0', { url: 'https://example.com/BitShiftDev/mycel/releases/tag/v0.3.0' }),
        release('nightly'),
      ]),
    ).toBeNull();
  });

  it('meldet nichts, wenn die eigene Version unlesbar ist', () => {
    expect(pickAvailableUpdate('unbekannt', [release('v9.0.0')])).toBeNull();
  });
});

describe('isUpdateCheckDue', () => {
  const now = 1_000 * UPDATE_CHECK_INTERVAL_MS;
  it('fragt eingeschaltet höchstens einmal am Tag', () => {
    expect(isUpdateCheckDue({ enabled: true, lastCheck: null }, now)).toBe(true);
    expect(isUpdateCheckDue({ enabled: true, lastCheck: now - 1000 }, now)).toBe(false);
    expect(
      isUpdateCheckDue({ enabled: true, lastCheck: now - UPDATE_CHECK_INTERVAL_MS }, now),
    ).toBe(true);
    expect(isUpdateCheckDue({ enabled: false, lastCheck: null }, now)).toBe(false);
  });

  it('fragt nach einer zurückgestellten Uhr', () => {
    expect(isUpdateCheckDue({ enabled: true, lastCheck: now + 60_000 }, now)).toBe(true);
  });
});

describe('Zustand', () => {
  const base: UpdateState = {
    current: '0.1.0-beta.1',
    enabled: true,
    lastCheck: 5,
    available: {
      version: '0.1.0-beta.2',
      tag: 'v0.1.0-beta.2',
      url: page('v0.1.0-beta.2'),
      prerelease: true,
      signature: 'valid',
      size: 1000,
    },
    rejected: null,
    notified: null,
    error: null,
    install: { phase: 'idle', error: null },
  };

  it('weist auf jede Version einmal hin', () => {
    expect(shouldNotifyUpdate(base)).toBe(true);
    expect(shouldNotifyUpdate({ ...base, notified: '0.1.0-beta.2' })).toBe(false);
    expect(shouldNotifyUpdate({ ...base, available: null })).toBe(false);
  });

  it('prüft die Antwort des Main-Prozesses', () => {
    expect(parseUpdateState(base)).toEqual(base);
    // Stand von vor der Signaturprüfung.
    expect(
      parseUpdateState({ ...base, available: { ...base.available, signature: undefined } })
        .available?.signature,
    ).toBe('missing');
    const rejected = { version: '0.2.0', reason: 'signature' } as const;
    expect(parseUpdateState({ ...base, available: null, rejected }).rejected).toEqual(rejected);
    expect(
      parseUpdateState({ ...base, available: { ...base.available, url: 'https://example.com/' } })
        .available,
    ).toBeNull();
    expect(parseUpdateState(null)).toEqual({
      current: 'unbekannt',
      enabled: false,
      lastCheck: null,
      available: null,
      rejected: null,
      notified: null,
      error: null,
      install: { phase: 'unavailable' },
    });
  });

  it('bietet den Download nur für signierte Versionen mit Paket für dieses System an', () => {
    expect(canDownloadUpdate(base)).toBe(true);
    const available = base.available!;
    expect(canDownloadUpdate({ ...base, available: { ...available, size: null } })).toBe(false);
    expect(canDownloadUpdate({ ...base, available: { ...available, signature: 'missing' } })).toBe(
      false,
    );
    expect(canDownloadUpdate({ ...base, install: { phase: 'unavailable' } })).toBe(false);
    expect(canDownloadUpdate({ ...base, install: { phase: 'checking' } })).toBe(false);
  });

  it('beschreibt Fehler mit nächstem Schritt', () => {
    expect(describeUpdateCheckError({ code: 'network', message: 'offline' })).toContain(
      'Internetverbindung',
    );
    expect(describeUpdateCheckError({ code: 'http', status: 404 })).toContain('404');
  });
});
