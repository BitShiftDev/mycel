import { describe, expect, it, vi } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import { colorThemesFromJson } from './color-themes';
import { VaultConfig } from './vault-config';

const FILE = '.mycel/color-themes.json';

describe('colorThemesFromJson', () => {
  it('liest nur brauchbare Themes und Farben', () => {
    expect(
      colorThemesFromJson({
        themes: [
          { id: 'a', name: ' Meer ', light: { text: '#ABC', link: 'blau', fremd: '#000000' } },
          { id: 'a', name: 'Doppelt' },
          { id: 'b', name: '  ' },
          { name: 'Ohne ID' },
          'kaputt',
        ],
      }),
    ).toEqual([{ id: 'a', name: 'Meer', light: { text: '#aabbcc' }, dark: {} }]);
    expect(colorThemesFromJson({ themes: 'kaputt' })).toEqual([]);
  });
});

describe('VaultConfig mit eigenen Farbthemes', () => {
  it('schreibt in den eigenen Ordner und meldet Änderungen, auch von außen', async () => {
    const adapter = new MemoryVaultAdapter({});
    const config = new VaultConfig(adapter);
    await config.load();
    const listener = vi.fn();
    config.on(listener);

    const theme = { id: 'a', name: 'Meer', light: { text: '#112233' }, dark: {} };
    await config.setColorThemes([theme]);
    expect(config.colorThemes).toEqual([theme]);
    expect(JSON.parse(await adapter.read(FILE))).toEqual({ themes: [theme] });
    expect(listener).toHaveBeenCalledTimes(1);

    await adapter.write(FILE, JSON.stringify({ themes: [{ ...theme, name: 'See' }] }));
    await config.handleChanges([{ type: 'modify', path: FILE } as never]);
    expect(config.colorThemes[0]?.name).toBe('See');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('merkt sich die Auswahl in der eigenen Darstellung', async () => {
    const adapter = new MemoryVaultAdapter({});
    const config = new VaultConfig(adapter);
    await config.load();
    await config.updateAppearance({ colorTheme: 'a' });
    expect(config.appearance.colorTheme).toBe('a');
    expect(JSON.parse(await adapter.read('.mycel/appearance.json'))).toEqual({
      mycelColorTheme: 'a',
    });
  });
});
