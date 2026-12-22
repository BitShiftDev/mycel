import { describe, expect, it } from 'vitest';
import { parseRepositoryAddress } from './repository-address';

describe('parseRepositoryAddress', () => {
  it.each([
    'https://github.com/name/notizen',
    'https://github.com/name/notizen.git',
    'https://www.github.com/name/notizen/tree/main/Ordner?tab=readme',
    ' github.com/name/notizen/ ',
    'https://name@github.com/name/notizen.git',
    'name/notizen',
  ])('erkennt %s als Repository auf GitHub', (input) => {
    expect(parseRepositoryAddress(input)).toEqual({
      address: 'https://github.com/name/notizen.git',
      gitHubRepo: 'name/notizen',
    });
  });

  it.each([
    'git@github.com:name/notizen.git',
    'ssh://git@server.example:2222/notizen.git',
    'https://gitlab.com/gruppe/unter/notizen.git',
    'https://github.com.example.org/name/notizen',
    '/srv/git/meine notizen.git',
    'C:\\Git\\notizen.git',
  ])('lässt %s, wie es ist', (address) => {
    expect(parseRepositoryAddress(address)).toEqual({ address, gitHubRepo: null });
  });

  it.each([
    '',
    'notizen',
    'ext::sh -c whoami',
    'ext::whoami',
    '--upload-pack=whoami',
    '-x@server:pfad',
    'http://server.example/notizen.git',
    'https://name:token@github.com/name/notizen.git',
    'https://github.com/name',
    'https://server.example/a b',
    'ssh://-oProxyCommand=x/y',
    '/srv/a\nb',
  ])('lehnt „%s“ ab', (input) => {
    expect(() => parseRepositoryAddress(input)).toThrow();
  });
});
