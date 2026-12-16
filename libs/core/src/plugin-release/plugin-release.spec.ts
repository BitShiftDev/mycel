import { describe, expect, it } from 'vitest';
import {
  describePluginReleaseError,
  isGitHubHostUrl,
  isReleaseAssetUrl,
  parseGitHubRepo,
  parsePluginReleaseRequest,
  parseReleaseInfo,
  repoOfReleasePage,
} from './plugin-release';

describe('parseGitHubRepo', () => {
  it('reads owner/repo and the usual ways to write a GitHub address', () => {
    const expected = { owner: 'blacksmithgu', name: 'obsidian-dataview' };
    for (const input of [
      'blacksmithgu/obsidian-dataview',
      '  blacksmithgu/obsidian-dataview  ',
      'github.com/blacksmithgu/obsidian-dataview',
      'https://github.com/blacksmithgu/obsidian-dataview',
      'https://www.github.com/blacksmithgu/obsidian-dataview/',
      'https://github.com/blacksmithgu/obsidian-dataview.git',
      'https://github.com/blacksmithgu/obsidian-dataview/releases/tag/0.5.67',
      'http://github.com/blacksmithgu/obsidian-dataview?tab=readme',
      'blacksmithgu/obsidian-dataview.git',
    ]) {
      expect(parseGitHubRepo(input), input).toEqual(expected);
    }
    expect(parseGitHubRepo('a/b.c_d-e')).toEqual({ owner: 'a', name: 'b.c_d-e' });
  });

  it('rejects anything that is not a repository on GitHub', () => {
    for (const input of [
      '',
      'dataview',
      'owner/repo/extra',
      'https://gitlab.com/owner/repo',
      'gitlab.com/owner/repo',
      'git@github.com:owner/repo.git',
      'https://github.com/owner',
      'owner/..',
      '../repo',
      '-owner/repo',
      'own_er/repo',
      'owner/re po',
      'file:///etc/passwd',
    ]) {
      expect(parseGitHubRepo(input), input).toBeNull();
    }
  });
});

describe('parsePluginReleaseRequest', () => {
  it('accepts only owner/repo, never an address', () => {
    expect(parsePluginReleaseRequest({ repo: 'a/b', withCode: true })).toEqual({
      repo: { owner: 'a', name: 'b' },
      withCode: true,
    });
    expect(() =>
      parsePluginReleaseRequest({ repo: 'https://github.com/a/b', withCode: true }),
    ).toThrow(/owner\/repo/);
    expect(() => parsePluginReleaseRequest({ repo: 'a/b' })).toThrow(/withCode/);
    expect(() => parsePluginReleaseRequest(null)).toThrow();
  });
});

describe('address checks', () => {
  it('knows the hosts of GitHub only over https', () => {
    expect(isGitHubHostUrl('https://api.github.com/repos/a/b')).toBe(true);
    expect(isGitHubHostUrl('https://release-assets.githubusercontent.com/x')).toBe(true);
    expect(isGitHubHostUrl('http://github.com/a/b')).toBe(false);
    expect(isGitHubHostUrl('https://github.com.example.org/a')).toBe(false);
    expect(isGitHubHostUrl('kein url')).toBe(false);
  });

  it('accepts downloads only from the releases of the same repository', () => {
    const repo = { owner: 'Owner', name: 'Repo' };
    expect(
      isReleaseAssetUrl('https://github.com/owner/repo/releases/download/1.0.0/main.js', repo),
    ).toBe(true);
    expect(
      isReleaseAssetUrl('https://github.com/other/repo/releases/download/1.0.0/main.js', repo),
    ).toBe(false);
    expect(isReleaseAssetUrl('https://example.org/owner/repo/releases/download/x', repo)).toBe(
      false,
    );
    expect(
      isReleaseAssetUrl(
        'https://github.com/owner/repo/releases/download/../../other/repo/main.js',
        repo,
      ),
    ).toBe(false);
  });

  it('reads the repository from the page of a release', () => {
    expect(repoOfReleasePage('https://github.com/New/name/releases/tag/1.0')).toEqual({
      owner: 'New',
      name: 'name',
    });
    expect(repoOfReleasePage('https://example.org/a/b/releases/tag/1.0')).toBeNull();
    expect(repoOfReleasePage('https://github.com/a/b')).toBeNull();
  });
});

describe('parseReleaseInfo', () => {
  it('keeps tag, page and the assets with name, address and size', () => {
    expect(
      parseReleaseInfo({
        tag_name: '1.2.0',
        html_url: 'https://github.com/a/b/releases/tag/1.2.0',
        assets: [
          { name: 'main.js', browser_download_url: 'https://github.com/x', size: 10 },
          { name: 'kaputt' },
          null,
        ],
      }),
    ).toEqual({
      tag: '1.2.0',
      url: 'https://github.com/a/b/releases/tag/1.2.0',
      assets: [{ name: 'main.js', url: 'https://github.com/x', size: 10 }],
    });
    expect(() => parseReleaseInfo({ message: 'Not Found' })).toThrow();
  });
});

describe('describePluginReleaseError', () => {
  it('names the case and a next step', () => {
    expect(describePluginReleaseError({ code: 'repo-not-found', repo: 'a/b' })).toContain(
      'Schreibweise',
    );
    expect(
      describePluginReleaseError({
        code: 'asset-missing',
        repo: 'a/b',
        tag: '1.0',
        asset: 'main.js',
      }),
    ).toContain('main.js');
    const reset = new Date(2026, 11, 13, 14, 5).getTime();
    expect(describePluginReleaseError({ code: 'rate-limited', resetAt: reset })).toContain(
      '14:05 Uhr',
    );
    expect(describePluginReleaseError({ code: 'network', message: 'offline' })).toContain(
      'Internetverbindung',
    );
    expect(
      describePluginReleaseError({ code: 'too-large', asset: 'main.js', limit: 64 * 1024 * 1024 }),
    ).toContain('64 MB');
  });
});
