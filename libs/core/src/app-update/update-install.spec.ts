import { describe, expect, it } from 'vitest';
import {
  describeUpdateInstallError,
  formatMegabytes,
  parseUpdateInstallState,
  parseUpdateOutcome,
  releasePageUrl,
  type UpdateInstallState,
} from './update-install';

describe('parseUpdateInstallState', () => {
  it.each<UpdateInstallState>([
    { phase: 'unavailable' },
    { phase: 'idle', error: null },
    { phase: 'idle', error: { code: 'disk-full', needed: 5 } },
    { phase: 'checking' },
    { phase: 'downloading', version: '0.2.0', received: 1, total: 2 },
    { phase: 'idle', error: { code: 'blocked' } },
    { phase: 'ready', version: '0.2.0', onQuit: true, installsAfterExit: true },
  ])('lässt einen gültigen Stand unverändert: %o', (state) => {
    expect(parseUpdateInstallState(state)).toEqual(state);
  });

  it.each([null, 'ready', { phase: 'ready' }, { phase: 'downloading', version: '1.0.0' }])(
    'macht aus Unlesbarem „nicht möglich“: %o',
    (value) => {
      expect(parseUpdateInstallState(value)).toEqual({ phase: 'unavailable' });
    },
  );
});

describe('parseUpdateOutcome', () => {
  it('liest Erfolg und Fehler, sonst nichts', () => {
    const failed = { kind: 'failed', version: '0.2.0', error: { code: 'forged' } };
    expect(parseUpdateOutcome({ kind: 'updated', version: '0.2.0' })).toEqual({
      kind: 'updated',
      version: '0.2.0',
    });
    expect(parseUpdateOutcome(failed)).toEqual(failed);
    expect(parseUpdateOutcome({ ...failed, error: { code: 'neu' } })).toBeNull();
    expect(parseUpdateOutcome(null)).toBeNull();
  });
});

describe('Texte', () => {
  it('nennt Größe, Seite des Release und den nächsten Schritt', () => {
    expect(formatMegabytes(131_594_577)).toBe('125 MB');
    expect(releasePageUrl('0.2.0')).toBe(
      'https://github.com/BitShiftDev/mycel/releases/tag/v0.2.0',
    );
    expect(describeUpdateInstallError({ code: 'forged' })).toBe(
      'Das Update ist nicht echt oder beschädigt und wurde nicht installiert.',
    );
    expect(describeUpdateInstallError({ code: 'disk-full', needed: 131_594_577 })).toContain(
      '125 MB',
    );
  });
});
