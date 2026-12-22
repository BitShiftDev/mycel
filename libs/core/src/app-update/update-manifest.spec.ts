import { describe, expect, it } from 'vitest';
import {
  parseUpdateManifest,
  releaseFileUrl,
  selectUpdatePackage,
  UPDATE_APP_ID,
  type UpdateContext,
  type UpdateRejection,
} from './update-manifest';

const LINUX = {
  platform: 'linux',
  arch: 'x64',
  name: 'Mycel-0.2.0-x86_64.AppImage',
  size: 131_369_212,
  sha512: '0123456789abcdef'.repeat(8),
};
const WINDOWS = { ...LINUX, platform: 'win32', name: 'Mycel-Setup-0.2.0-x64.exe' };

const MANIFEST = {
  schema: 1,
  app: UPDATE_APP_ID,
  version: '0.2.0',
  channel: 'stable',
  files: [LINUX, WINDOWS],
};

const CONTEXT: UpdateContext = {
  current: '0.1.0',
  highestSeen: null,
  release: '0.2.0',
  platform: 'linux',
  arch: 'x64',
};

const parse = (extra: Record<string, unknown> = {}) =>
  parseUpdateManifest(JSON.stringify({ ...MANIFEST, ...extra }));

function rejects(run: () => unknown, reason: UpdateRejection): void {
  expect(run).toThrow(expect.objectContaining({ reason }));
}

describe('parseUpdateManifest', () => {
  it('liest Version, Kanal und Pakete und übergeht unbekannte Felder', () => {
    expect(parse({ notes: 'neu' })).toEqual({
      version: '0.2.0',
      channel: 'stable',
      files: [LINUX, WINDOWS],
    });
  });

  it('lehnt eine andere App ab', () => {
    rejects(() => parse({ app: 'app.andere.desktop' }), 'app');
    rejects(() => parse({ app: undefined }), 'app');
  });

  it.each<[string, Record<string, unknown>]>([
    ['kein Schema', { schema: undefined }],
    ['Schema als Text', { schema: '1' }],
    ['Version mit v', { version: 'v0.2.0' }],
    ['unlesbare Version', { version: '0.2' }],
    ['Beta als stabil', { version: '0.2.0-beta.1' }],
    ['stabil als Beta', { channel: 'beta' }],
    ['keine Pakete', { files: [] }],
    ['Pakete fehlen', { files: undefined }],
    ['zwei Pakete für ein System', { files: [LINUX, LINUX] }],
    ['Pfad statt Dateiname', { files: [{ ...LINUX, name: '../Mycel.AppImage' }] }],
    ['Pfad unter Windows', { files: [{ ...WINDOWS, name: 'C:\\Mycel.exe' }] }],
    ['versteckte Datei', { files: [{ ...LINUX, name: '.bashrc' }] }],
    ['Größe null', { files: [{ ...LINUX, size: 0 }] }],
    ['Größe als Text', { files: [{ ...LINUX, size: '131369212' }] }],
    ['zu kurze Prüfsumme', { files: [{ ...LINUX, sha512: 'abc' }] }],
    ['Paket ist null', { files: [null] }],
  ])('lehnt ab: %s', (_name, extra) => {
    rejects(() => parse(extra), 'format');
  });

  it('lehnt ab, was kein JSON-Objekt ist', () => {
    rejects(() => parseUpdateManifest('{'), 'format');
    rejects(() => parseUpdateManifest('null'), 'format');
  });
});

describe('selectUpdatePackage', () => {
  const select = (context: Partial<UpdateContext>, extra: Record<string, unknown> = {}) =>
    selectUpdatePackage(parse(extra), { ...CONTEXT, ...context });

  it('findet das Paket für das laufende System', () => {
    expect(select({})).toEqual(LINUX);
    expect(select({ platform: 'win32' })).toEqual(WINDOWS);
    expect(select({ highestSeen: '0.2.0' })).toEqual(LINUX);
  });

  it('lehnt eine Update-Datei von einem anderen Release ab', () => {
    rejects(() => select({ release: '0.9.0' }), 'version');
  });

  it('lehnt eine Beta für stabile Nutzer ab, nicht für Beta-Nutzer', () => {
    const beta = { version: '0.2.0-beta.1', channel: 'beta' };
    rejects(() => select({ release: '0.2.0-beta.1' }, beta), 'channel');
    expect(select({ release: '0.2.0-beta.1', current: '0.1.0-beta.1' }, beta)).toEqual(LINUX);
  });

  it('lehnt dieselbe und ältere Versionen ab', () => {
    rejects(() => select({ current: '0.2.0' }), 'downgrade');
    rejects(() => select({ current: '0.3.0' }), 'downgrade');
    rejects(() => select({ highestSeen: '0.2.1' }), 'downgrade');
  });

  it('lehnt ein System ohne Paket ab', () => {
    rejects(() => select({ platform: 'darwin' }), 'platform');
    rejects(() => select({ arch: 'arm64' }), 'platform');
  });

  it('prüft auch bei einem neueren Format die Version, bevor es auf das Release verweist', () => {
    const newer = { schema: 2, channel: undefined, files: { neu: true } };
    rejects(() => select({}, newer), 'platform');
    rejects(() => select({ release: '99.0.0' }, newer), 'version');
    rejects(() => select({ current: '0.2.0' }, newer), 'downgrade');
  });
});

describe('releaseFileUrl', () => {
  it('zeigt nur auf Releases des Projekts', () => {
    expect(releaseFileUrl('v0.2.0', 'mycel-update.json')).toBe(
      'https://github.com/BitShiftDev/mycel/releases/download/v0.2.0/mycel-update.json',
    );
    expect(releaseFileUrl('../../x', 'a')).toContain('/download/..%2F..%2Fx/a');
  });
});
