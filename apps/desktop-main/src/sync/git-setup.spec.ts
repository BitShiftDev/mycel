import { execFileSync } from 'node:child_process';
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { Git } from './git';
import { GitError } from './git-errors';
import { GitSetup } from './git-setup';
import type { GitHubLogin } from './github-login';
import { Device, folder, laptop, server, start, useDevices } from './testing/devices';

const noLogin = { isAvailable: false, isSignedIn: async () => false } as unknown as GitHubLogin;

useDevices();

describe('GitSetup', () => {
  let tablet: Device;
  let setup: GitSetup;
  beforeEach(async () => {
    const root = path.join(folder, 'Tablet');
    await mkdir(root);
    tablet = new Device(root, 'Tablet');
    setup = new GitSetup(root, noLogin);
  });
  const connect = async () => {
    const probe = await setup.probe(server);
    await setup.connect(server);
    return probe;
  };

  it('verbindet einen Vault mit einem leeren Repository und lädt ihn hoch', async () => {
    await tablet.write('Notiz.md', 'Text');
    expect((await setup.status()).repository).toBe('none');
    expect(await connect()).toEqual({ status: 'ready', address: server, branch: null });
    expect((await setup.status()).repository).toBe('linked');
    expect(await tablet.sync.target()).toEqual({ address: server, branch: 'main' });
    expect(await tablet.run()).toMatchObject({ sent: 1, received: 0 });
    await laptop.run();
    expect(await laptop.read('Notiz.md')).toBe('Text');
  });

  it('holt ein Repository in einen leeren Vault, auch mit anderem Hauptbranch', async () => {
    execFileSync('git', ['-C', server, 'symbolic-ref', 'HEAD', 'refs/heads/master']);
    laptop.git('symbolic-ref', 'HEAD', 'refs/heads/master');
    await laptop.write('Ordner/Notiz.md', 'Text');
    await laptop.run();
    expect(await connect()).toMatchObject({ branch: 'master' });
    expect(await tablet.run()).toMatchObject({ sent: 0, received: 1 });
    expect(await tablet.files()).toEqual(['Ordner/Notiz.md']);
    expect(tablet.git('rev-parse', 'HEAD')).toBe(laptop.git('rev-parse', 'HEAD'));
    expect(tablet.git('status', '--porcelain')).toBe('');
  });

  it('führt zwei gefüllte Seiten zusammen, ohne etwas zu verlieren', async () => {
    await start({ 'Gleich.md': 'gleich', 'Anders.md': 'vom Laptop', 'Nur Laptop.md': 'L' });
    await tablet.write('Gleich.md', 'gleich');
    await tablet.write('Anders.md', 'vom Tablet');
    await tablet.write('Nur Tablet.md', 'T');
    await connect();
    const { conflicts } = await tablet.run();
    expect(conflicts).toHaveLength(1);
    expect(await tablet.read('Anders.md')).toBe('vom Tablet');
    expect(await tablet.read(conflicts[0]!.copy)).toBe('vom Laptop');
    await laptop.run();
    expect(await laptop.files()).toEqual(await tablet.files());
    expect(await laptop.files()).toHaveLength(5);
    // Danach mischt Mycel nichts Fremdes mehr dazu.
    expect(() => tablet.git('config', '--get', 'mycel.joinHistories')).toThrow();
  });

  it('behält Commits und Branch eines Repositorys ohne Server', async () => {
    await start({ 'Notiz.md': 'Text' });
    tablet.git('init', '--quiet', '--initial-branch=arbeit');
    await tablet.write('Eigene.md', 'E');
    tablet.git('add', '-A');
    tablet.git('-c', 'user.name=T', '-c', 'user.email=t@example.org', 'commit', '-qm', 'Alt');
    const own = tablet.git('rev-parse', 'HEAD');
    expect((await setup.status()).repository).toBe('unlinked');
    await connect();
    await tablet.run();
    expect(tablet.git('merge-base', '--is-ancestor', own, 'HEAD')).toBe('');
    expect(tablet.git('symbolic-ref', '--short', 'HEAD')).toBe('arbeit');
    expect(execFileSync('git', ['-C', server, 'branch'], { encoding: 'utf8' })).toBe('* main\n');
  });

  it('ändert beim Prüfen nichts und lehnt falsche Ziele und Ordner ab', async () => {
    await expect(setup.probe(path.join(folder, 'fehlt.git'))).rejects.toThrow(GitError);
    await expect(setup.connect(server)).rejects.toThrow('noch nicht geprüft');
    await expect(access(tablet.file('.git'))).rejects.toThrow();

    await expect(new GitSetup(laptop.root, noLogin).probe(server)).rejects.toThrow('schon');
    const inner = path.join(laptop.root, 'Unterordner');
    await mkdir(inner);
    await expect(new GitSetup(inner, noLogin).probe(server)).rejects.toThrow('ganze Repositorys');
  });

  it('fragt bei GitHub nach Anmeldung und Freigabe und merkt sich, wer sich anmeldet', async () => {
    let isSignedIn = false;
    let isGranted = false;
    const login = {
      isAvailable: true,
      grantUrl: 'https://github.com/apps/x/installations/new',
      isSignedIn: async () => isSignedIn,
      token: async () => 'ghu_x',
    } as unknown as GitHubLogin;
    const seen: (string | undefined)[] = [];
    /** Git ohne eigene Zugangsdaten und ohne Netz. */
    class Outside extends Git {
      override run(...[args, call]: Parameters<Git['run']>): ReturnType<Git['run']> {
        if (args[0] === 'credential') return Promise.reject(new GitError('', 'disabled'));
        if (args[0] !== 'ls-remote') return super.run(args, call);
        seen.push(call?.env?.['MYCEL_GITHUB_TOKEN']);
        if (!isGranted) return Promise.reject(new GitError('', 'remote: Repository not found.'));
        return Promise.resolve({ code: 0, stdout: Buffer.from(''), stderr: '' });
      }
    }
    setup = new GitSetup(tablet.root, login, new Outside(folder));
    expect(await setup.probe('name/notizen')).toEqual({ status: 'login' });
    isSignedIn = true;
    expect(await setup.probe('name/notizen')).toMatchObject({
      status: 'access',
      repo: 'name/notizen',
    });
    isGranted = true;
    const address = 'https://github.com/name/notizen.git';
    expect(await setup.probe('name/notizen')).toEqual({ status: 'ready', address, branch: null });
    expect(seen).toEqual(['ghu_x', 'ghu_x']);
    await setup.connect(address);
    expect(await setup.status()).toMatchObject({ usesGitHubLogin: true, isSignedIn: true });
    expect(tablet.git('config', '--list', '--local')).not.toContain('ghu_');

    const git = new Git(tablet.root, async () => ({ MYCEL_GITHUB_TOKEN: 'ghu_x' }));
    expect(await git.networkEnvironment()).toMatchObject({ MYCEL_GITHUB_TOKEN: 'ghu_x' });
    const other = new Git(laptop.root, async () => ({ MYCEL_GITHUB_TOKEN: 'ghu_x' }));
    expect(await other.networkEnvironment()).not.toHaveProperty('MYCEL_GITHUB_TOKEN');
  });

  it('lehnt getrennte Verläufe weiter ab, wenn niemand den Vault so verbunden hat', async () => {
    await start({ 'Notiz.md': 'Text' });
    tablet.git('init', '--quiet', '--initial-branch=main');
    await writeFile(tablet.file('Eigene.md'), 'E');
    tablet.git('remote', 'add', 'origin', server);
    await expect(tablet.run()).rejects.toThrow('keinen gemeinsamen Ausgangsstand');
  });
});
