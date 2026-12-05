import { describe, expect, it } from 'vitest';
import { parseResourceUrl, RESOURCE_SCHEME, resourceBaseUrl, resourceUrl } from './resource-url';

const base = resourceBaseUrl('abc-123');

describe('resourceUrl', () => {
  it('uses its own scheme with the vault id as host', () => {
    expect(base).toBe(`${RESOURCE_SCHEME}://abc-123/`);
  });

  it('encodes each segment and appends the modification time', () => {
    expect(resourceUrl(base, 'Anhänge/Bild #1 (100%)?.png', 1700000000123.7)).toBe(
      `${base}Anh%C3%A4nge/Bild%20%231%20(100%25)%3F.png?1700000000124`,
    );
  });

  it('leaves out the query without a modification time', () => {
    expect(resourceUrl(base, '/.obsidian//plugins/x/logo.svg')).toBe(
      `${base}.obsidian/plugins/x/logo.svg`,
    );
  });

  it('returns the base for the vault root, so plugins can append to it', () => {
    expect(resourceUrl(base, '', 5)).toBe(base);
    expect(resourceUrl(base, '/')).toBe(base);
  });
});

describe('parseResourceUrl', () => {
  it('reverses resourceUrl', () => {
    const path = 'Anhänge/Bild #1 (100%)?.png';
    expect(parseResourceUrl(resourceUrl(base, path, 42))).toEqual({ vaultId: 'abc-123', path });
    expect(parseResourceUrl(base)).toEqual({ vaultId: 'abc-123', path: '/' });
  });

  it('ignores query and fragment', () => {
    expect(parseResourceUrl(`${base}Ton.mp3?17#t=10`)?.path).toBe('Ton.mp3');
  });

  it('never leaves the vault root through dot segments', () => {
    expect(parseResourceUrl(`${base}../../etc/passwd`)?.path).toBe('etc/passwd');
    expect(parseResourceUrl(`${base}a/%2e%2e/%2E%2E/b`)?.path).toBe('b');
  });

  it.each([
    `${base}..%2F..%2Fetc%2Fpasswd`,
    `${base}a%5C..%5C..%5Cb`,
    `${base}a%00.png`,
    `${base}kaputt%`,
    'file:///etc/passwd',
    `${RESOURCE_SCHEME}:ohne-host`,
    'kein Link',
  ])('rejects %s', (url) => {
    expect(parseResourceUrl(url)).toBeNull();
  });
});
