import { describe, expect, it } from 'vitest';
import { findGit } from './git';
import { describeGitFailure, GIT_MISSING, GitError } from './git-errors';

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
    expect(() => findGit('win32', { PATH: 'C:\\Tools' }, () => false)).toThrow(GIT_MISSING);
    expect(findGit('linux', {})).toBe('git');
  });
});

describe('describeGitFailure', () => {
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
