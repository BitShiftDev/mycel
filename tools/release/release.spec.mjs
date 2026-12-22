import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readSignedManifest } from '../../apps/desktop-main/src/app-update/update-signature.ts';
import { selectUpdatePackage } from '../../libs/core/src/app-update/update-manifest.ts';
import { writeKeys } from './generate-keys.mjs';
import { createKeyFile, openKeyFile } from './key-file.mjs';
import { inspectRelease, signManifest, updatePackages } from './sign.mjs';

const COMMIT = 'c'.repeat(40);
const TAG = 'v0.2.0-beta.1';

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mycel-release-spec-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const sha = (algorithm, text) => createHash(algorithm).update(text).digest('hex');

/** `gh` zum Nachbauen: ein Release mit den drei Paketen; `change` verfälscht einen Teil davon. */
function fakeGh(change = {}) {
  const contents = Object.fromEntries(
    updatePackages(TAG.slice(1)).map(({ name }) => [name, `Inhalt von ${name}`]),
  );
  const sums = Object.entries(contents)
    .map(([name, text]) => `${sha('sha256', text)}  ${name}\n`)
    .join('');
  const files = { ...contents, 'SHA256SUMS.txt': sums, ...change.files };
  const assets = Object.keys(files)
    .filter((name) => files[name] !== null)
    .map((name, id) => ({ name, id }));
  const release = { tag_name: TAG, draft: change.draft ?? true, assets };
  const calls = [];
  const gh = (args, stdoutPath) => {
    calls.push(args);
    if (args[0] === 'attestation') {
      if (change.attestation === false) throw new Error('kein Nachweis');
      return '';
    }
    const url = args[1];
    if (url.includes('/releases?')) return JSON.stringify(change.releases ?? [release]);
    if (url.includes('/commits/')) return JSON.stringify({ sha: COMMIT });
    if (url.includes('/compare/')) return JSON.stringify({ status: change.status ?? 'behind' });
    const asset = assets.find(({ id }) => url.endsWith(`/assets/${id}`));
    writeFileSync(stdoutPath, files[asset.name]);
    return '';
  };
  return { gh, calls, contents };
}

const inspect = (gh, extra = {}) =>
  inspectRelease({ tag: TAG, dir, requireDraft: true, gh, ...extra });

describe('Schlüssel', () => {
  it('schreibt beide Schlüsseldateien nur für den Nutzer lesbar und überschreibt nichts', () => {
    const publicKeysPath = join(dir, 'update-keys.json');
    writeFileSync(publicKeysPath, '[]\n');
    const options = {
      dir: join(dir, 'keys'),
      publicKeysPath,
      passphrases: { active: 'erste Passphrase', reserve: 'zweite Passphrase' },
    };
    const { active, reserve } = writeKeys(options);
    const published = readFileSync(publicKeysPath, 'utf8');
    expect(JSON.parse(published).map(({ name }) => name)).toEqual(['aktiv', 'reserve']);
    expect(published).not.toContain('privateKey');
    if (process.platform !== 'win32') expect(statSync(active).mode & 0o777).toBe(0o600);

    const reserveFile = JSON.parse(readFileSync(reserve, 'utf8'));
    expect(openKeyFile(reserveFile, 'zweite Passphrase').asymmetricKeyType).toBe('ed25519');
    expect(() => openKeyFile(reserveFile, 'erste Passphrase')).toThrow('Passphrase ist falsch');

    expect(() => writeKeys(options)).toThrow('stehen schon Schlüssel');
    writeFileSync(publicKeysPath, '[]\n');
    expect(() => writeKeys(options)).toThrow('nicht überschrieben');
  });
});

describe('inspectRelease', () => {
  it('prüft Commit, Prüfsummen und Herkunft und beschreibt die Pakete', async () => {
    const { gh, calls, contents } = fakeGh();
    const manifest = await inspect(gh);
    expect(manifest).toMatchObject({ version: '0.2.0-beta.1', channel: 'beta' });
    expect(manifest.files).toHaveLength(3);
    const name = 'Mycel-0.2.0-beta.1-x86_64.AppImage';
    expect(manifest.files[0]).toEqual({
      platform: 'linux',
      arch: 'x64',
      name,
      size: contents[name].length,
      sha512: sha('sha512', contents[name]),
    });
    const attestations = calls.filter(([command]) => command === 'attestation');
    expect(attestations).toHaveLength(3);
    expect(attestations[0]).toEqual(
      expect.arrayContaining(['--source-digest', COMMIT, '--source-ref', `refs/tags/${TAG}`]),
    );
  });

  it.each([
    ['einen Commit außerhalb von main', { status: 'diverged' }, 'liegt nicht auf main'],
    ['ein veröffentlichtes Release', { draft: false }, 'schon veröffentlicht'],
    ['ein fehlendes Release', { releases: [] }, 'gibt es kein Release'],
    ['einen fehlenden Herkunftsnachweis', { attestation: false }, 'kein Nachweis'],
    [
      'ein getauschtes Paket',
      { files: { 'Mycel-0.2.0-beta.1-arm64.AppImage': 'anders' } },
      'passt nicht zu SHA256SUMS.txt',
    ],
    [
      'ein fehlendes Paket',
      { files: { 'Mycel-Setup-0.2.0-beta.1-x64.exe': null } },
      'Am Release fehlt',
    ],
  ])('lehnt %s ab', async (_name, change, message) => {
    await expect(inspect(fakeGh(change).gh)).rejects.toThrow(message);
  });

  it('prüft auf Wunsch auch ein veröffentlichtes Release', async () => {
    const { gh } = fakeGh({ draft: false });
    await expect(inspect(gh, { requireDraft: false })).resolves.toMatchObject({ schema: 1 });
  });

  it('lehnt ab, was kein Tag einer Version ist', async () => {
    await expect(inspect(fakeGh().gh, { tag: '--help' })).rejects.toThrow('kein Tag');
  });
});

describe('signManifest', () => {
  it('erzeugt, was die App annimmt', async () => {
    const keyFile = createKeyFile('aktiv', 'eine Passphrase');
    const manifest = await inspect(fakeGh().gh);
    const { bytes, signature } = signManifest(manifest, openKeyFile(keyFile, 'eine Passphrase'));
    const read = readSignedManifest(bytes, Buffer.from(signature), [keyFile]);
    const context = { current: '0.1.0-beta.1', highestSeen: null, release: '0.2.0-beta.1' };
    expect(selectUpdatePackage(read, { ...context, platform: 'win32', arch: 'x64' }).name).toBe(
      'Mycel-Setup-0.2.0-beta.1-x64.exe',
    );

    const other = createKeyFile('fremd', 'eine Passphrase');
    expect(() => readSignedManifest(bytes, Buffer.from(signature), [other])).toThrow('signature');
  });
});
