import { describe, expect, it } from 'vitest';
import { isSecretId, parseSecretWrite } from './secrets-ipc';

describe('Geheimnis-IDs', () => {
  it('erlaubt Kleinbuchstaben, Ziffern und Bindestriche dazwischen', () => {
    expect(isSecretId('openai-api-key-2')).toBe(true);
    for (const id of ['', 'A', 'a b', '-a', 'a-', 'a--b', 'a_b', 'a'.repeat(65), 7]) {
      expect(isSecretId(id), String(id)).toBe(false);
    }
  });

  it('prüft Schreibaufträge', () => {
    expect(parseSecretWrite({ vault: '/v', id: 'key', value: null })).toEqual({
      vault: '/v',
      id: 'key',
      value: null,
    });
    expect(() => parseSecretWrite({ vault: '', id: 'key', value: 'x' })).toThrow('Vault');
    expect(() => parseSecretWrite({ vault: '/v', id: '__proto__', value: 'x' })).toThrow('ID');
    expect(() => parseSecretWrite({ vault: '/v', id: 'key', value: 3 })).toThrow('Text');
  });
});
