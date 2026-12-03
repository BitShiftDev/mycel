// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { getLanguage } from './language';

afterEach(() => document.documentElement.removeAttribute('lang'));

describe('getLanguage', () => {
  it('returns the language of the main document', () => {
    document.documentElement.lang = 'de';
    expect(getLanguage()).toBe('de');
  });

  it('falls back to en like the declaration says', () => {
    expect(getLanguage()).toBe('en');
  });
});
