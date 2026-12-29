import { isOfflineError } from '@mycel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findGit, Git } from './git';
import { describeGitFailure, gitMissing, GitError } from './git-errors';

describe('findGit', () => {
  const git = 'C:\\Program Files\\Git\\cmd\\git.exe';

  it('sucht unter Windows nur in absoluten Ordnern aus PATH, nie im Vault', () => {
    const asked: string[] = [];
    const exists = (file: string) => (asked.push(file), file === git);
    expect(
      findGit('win32', { Path: '.;bin;"C:\\Tools";C:\\Program Files\\Git\\cmd' }, exists),
    ).toBe(git);
    expect(asked).toEqual(['C:\\Tools\\git.exe', git]);
  });

  it('kennt den üblichen Ort und sagt, wenn Git fehlt', () => {
    expect(findGit('win32', {}, (file) => file === git)).toBe(git);
    expect(() => findGit('win32', { PATH: 'C:\\Tools' }, () => false)).toThrow(gitMissing());
    expect(findGit('linux', {})).toBe('git');
  });
});

describe('networkEnvironment', () => {
  afterEach(() => void vi.unstubAllEnvs());

  it('verbietet Anmeldefenster nur, wenn niemand den Sync angestoßen hat', async () => {
    vi.stubEnv('GIT_SSH_COMMAND', 'ssh -i eigener');
    const git = new Git('.');
    expect(await git.networkEnvironment({ isUnattended: true })).toEqual({
      GCM_INTERACTIVE: 'never',
    });
    expect(await git.networkEnvironment()).toEqual({});
  });
});

describe('describeGitFailure', () => {
  it('erkennt fehlendes Netz auch noch hinter IPC, eine abgelehnte Anmeldung nicht', () => {
    const overIpc = (output: string) =>
      new Error(
        `Error invoking remote method 'mycel:sync:prepare': GitError: ${describeGitFailure(output)}`,
      );
    expect(isOfflineError(overIpc('fatal: Could not resolve host: github.com'))).toBe(true);
    expect(isOfflineError(overIpc('fatal: Authentication failed for x'))).toBe(false);
  });

  it.each([
    [
      "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
      'Anmeldung',
    ],
    [
      'git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.',
      'Anmeldung',
    ],
    ['fatal: unable to access: Could not resolve host: github.com', 'nicht erreichbar'],
    [
      'error: cannot run ssh: No such file or directory\nfatal: unable to fork',
      'nur über https://',
    ],
    [
      'remote: error: GH001: Large files detected.\n ! [remote rejected] (pre-receive hook declined)',
      'zu groß',
    ],
    ["fatal: Unable to create '/v/.git/index.lock': File exists.", 'anderes Git-Programm'],
  ])('erklärt %j', (output, expected) => {
    expect(describeGitFailure(output)).toContain(expected);
  });

  it('nennt bei Unbekanntem den Grund, aber keine Zugangsdaten', () => {
    const output = 'hint: egal\nfatal: Unsinn bei https://timo:geheim@example.org/x.git';
    expect(describeGitFailure(output)).toBe(
      'Git meldet: fatal: Unsinn bei https://example.org/x.git',
    );
    expect(new GitError('', output).output).not.toContain('geheim');
  });
});
