import { describe, expect, it } from 'vitest';
import { parseManifest, PluginManifestError } from './manifest';

const source = '.obsidian/plugins/demo/manifest.json';

describe('parseManifest', () => {
  it('reads the required fields and leaves author and description empty when missing', () => {
    expect(
      parseManifest(
        JSON.stringify({ id: 'demo', name: 'Demo', version: '1.0.0', minAppVersion: '1.4.0' }),
        source,
      ),
    ).toEqual({
      id: 'demo',
      name: 'Demo',
      version: '1.0.0',
      minAppVersion: '1.4.0',
      author: '',
      description: '',
    });
  });

  it('accepts manifests without minAppVersion like older plugins ship them', () => {
    const manifest = parseManifest(
      JSON.stringify({ id: 'demo', name: 'Demo', version: '1.0.0' }),
      source,
    );
    expect(manifest.minAppVersion).toBe('0.0.0');
  });

  it('still requires id, name and version', () => {
    expect(() => parseManifest(JSON.stringify({ id: 'demo', name: 'Demo' }), source)).toThrow(
      PluginManifestError,
    );
    expect(() =>
      parseManifest(JSON.stringify({ id: '../raus', name: 'x', version: '1' }), source),
    ).toThrow('ungültige ID');
  });
});

describe('parseManifest mit eigenen Feldern', () => {
  it('behält unbekannte Felder und verwirft falsch getippte bekannte', () => {
    const manifest = parseManifest(
      JSON.stringify({ id: 'x', name: 'X', version: '1.0.0', versions: { a: '1' }, authorUrl: 3 }),
      'manifest.json',
    );
    expect(manifest).toMatchObject({ versions: { a: '1' } });
    expect('authorUrl' in manifest).toBe(false);
  });
});
