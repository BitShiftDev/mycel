import { describe, expect, it, vi } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import {
  appearanceFromJson,
  appearanceToJson,
  DEFAULT_APPEARANCE,
  MAX_FONT_SIZE,
  VaultConfig,
} from './vault-config';

async function loaded(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const config = new VaultConfig(adapter);
  await config.load();
  return { adapter, config };
}

describe('appearanceFromJson', () => {
  it('maps the file format of appearance.json', () => {
    expect(
      appearanceFromJson({
        theme: 'obsidian',
        cssTheme: 'Mond',
        enabledCssSnippets: ['a', 'b', 'a', 3],
        accentColor: '#AbC',
        baseFontSize: 18,
        textFontFamily: 'Serif',
      }),
    ).toEqual({
      ...DEFAULT_APPEARANCE,
      mode: 'dark',
      cssTheme: 'Mond',
      enabledCssSnippets: ['a', 'b'],
      accentColor: '#aabbcc',
      baseFontSize: 18,
      textFontFamily: 'Serif',
    });
    expect(appearanceFromJson({ theme: 'moonstone' }).mode).toBe('light');
  });

  it('falls back to defaults for broken values', () => {
    expect(
      appearanceFromJson({ theme: 42, accentColor: 'rot', baseFontSize: 400, cssTheme: null }),
    ).toEqual({ ...DEFAULT_APPEARANCE, baseFontSize: MAX_FONT_SIZE });
  });

  it('writes the same format back', () => {
    expect(appearanceToJson({ mode: 'light', accentColor: '#FFF', baseFontSize: 3 })).toEqual({
      theme: 'moonstone',
      accentColor: '#ffffff',
      baseFontSize: 10,
    });
  });
});

describe('Oberfläche', () => {
  it('bleibt klassisch, solange nichts Gültiges gespeichert ist', () => {
    expect(appearanceFromJson({}).design).toBe('classic');
    expect(appearanceFromJson({ mycelDesign: 'bunt' }).design).toBe('classic');
    expect(appearanceFromJson({ mycelDesign: 'mycel' }).design).toBe('mycel');
  });

  it('landet nur in der eigenen Datei', async () => {
    const adapter = new MemoryVaultAdapter({ '.obsidian/appearance.json': '{"theme":"obsidian"}' });
    const config = new VaultConfig(adapter);
    await config.load();
    expect(config.designDecided).toBe(false);
    await config.updateAppearance({ design: 'mycel' });

    expect(config.designDecided).toBe(true);
    expect(JSON.parse(await adapter.read('.mycel/appearance.json'))).toEqual({
      mycelDesign: 'mycel',
    });
    expect(await adapter.read('.obsidian/appearance.json')).toBe('{"theme":"obsidian"}');
  });
});

describe('VaultConfig', () => {
  it('layers own appearance over the one from .obsidian and app.json below both', async () => {
    const { config } = await loaded({
      '.obsidian/app.json': JSON.stringify({ useMarkdownLinks: true, theme: 'von-app' }),
      '.obsidian/appearance.json': JSON.stringify({ theme: 'obsidian', cssTheme: 'Mond' }),
      '.mycel/appearance.json': JSON.stringify({ cssTheme: 'Sonne' }),
    });

    expect(config.get('useMarkdownLinks')).toBe(true);
    expect(config.get('theme')).toBe('obsidian');
    expect(config.get('cssTheme')).toBe('Sonne');
    expect(config.get('fehlt')).toBeUndefined();
    expect(config.appearance).toMatchObject({ mode: 'dark', cssTheme: 'Sonne' });
  });

  it('treats missing and broken files as empty', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { config } = await loaded({
      '.obsidian/appearance.json': '{ kaputt',
      '.obsidian/app.json': '[1, 2]',
    });

    expect(config.appearance).toEqual(DEFAULT_APPEARANCE);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('writes changes only to its own folder and notifies listeners', async () => {
    const original = JSON.stringify({ theme: 'obsidian' });
    const { adapter, config } = await loaded({ '.obsidian/appearance.json': original });
    const listener = vi.fn();
    config.on(listener);

    await config.updateAppearance({ mode: 'light', enabledCssSnippets: ['breit'] });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(config.appearance).toMatchObject({ mode: 'light', enabledCssSnippets: ['breit'] });
    expect(await adapter.read('.obsidian/appearance.json')).toBe(original);
    expect(JSON.parse(await adapter.read('.mycel/appearance.json'))).toEqual({
      theme: 'moonstone',
      enabledCssSnippets: ['breit'],
    });
  });

  it('stays quiet when an update changes nothing', async () => {
    const { config } = await loaded({});
    const listener = vi.fn();
    config.on(listener);

    await config.updateAppearance({ mode: 'system' });

    expect(listener).not.toHaveBeenCalled();
  });

  it('reloads files changed on disk and reports only real changes', async () => {
    const { adapter, config } = await loaded({
      '.obsidian/appearance.json': JSON.stringify({ cssTheme: 'Mond' }),
    });
    const listener = vi.fn();
    config.on(listener);

    await adapter.write('.obsidian/appearance.json', JSON.stringify({ cssTheme: 'Sonne' }));
    expect(
      await config.handleChanges([{ type: 'update', path: '.obsidian/appearance.json' }]),
    ).toBe(true);
    expect(config.appearance.cssTheme).toBe('Sonne');

    expect(
      await config.handleChanges([{ type: 'update', path: '.obsidian/appearance.json' }]),
    ).toBe(false);
    expect(await config.handleChanges([{ type: 'update', path: 'Notiz.md' }])).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('behält, was sich während des Lesens der Datei in Mycel ändert', async () => {
    const { adapter, config } = await loaded({
      '.mycel/appearance.json': JSON.stringify({ cssTheme: 'Mond' }),
      '.mycel/templates.json': JSON.stringify({ folder: 'Alt' }),
    });

    // Das Lesen liefert den alten Stand erst, nachdem der Nutzer weitergemacht hat.
    const read = adapter.read.bind(adapter);
    vi.spyOn(adapter, 'read').mockImplementation(async (path) => {
      const text = await read(path);
      if (path === '.mycel/appearance.json') await config.updateAppearance({ cssTheme: 'Sonne' });
      if (path === '.mycel/templates.json')
        await config.updatePluginOptions('templates', { folder: 'Neu' });
      return text;
    });
    await config.handleChanges([
      { type: 'update', path: '.mycel/appearance.json' },
      { type: 'update', path: '.mycel/templates.json' },
    ]);

    expect(config.appearance.cssTheme).toBe('Sonne');
    expect(config.pluginOptions('templates')).toEqual({ folder: 'Neu' });
  });

  it('knows which paths are configuration files', () => {
    const config = new VaultConfig(new MemoryVaultAdapter(), { configDir: 'cfg/' });

    expect(config.affects('cfg/app.json')).toBe(true);
    expect(config.affects('.mycel/appearance.json')).toBe(true);
    expect(config.affects('.obsidian/app.json')).toBe(false);
  });
});

describe('VaultConfig property types', () => {
  it('legt eigene Typen über types.json und übergeht reservierte Namen', async () => {
    const { config } = await loaded({
      '.obsidian/types.json': JSON.stringify({
        types: { Status: 'text', frist: 'date', tags: 'text', kaputt: 3 },
      }),
      '.mycel/types.json': JSON.stringify({ types: { status: 'checkbox' } }),
    });

    expect([...config.propertyTypes]).toEqual([
      ['status', 'checkbox'],
      ['frist', 'date'],
    ]);
  });

  it('schreibt eigene Typen nur nach .mycel und meldet Änderungen', async () => {
    const { adapter, config } = await loaded({
      '.obsidian/types.json': JSON.stringify({ types: { frist: 'date' } }),
    });
    const settings = vi.fn();
    const types = vi.fn();
    config.on(settings);
    config.onPropertyTypes(types);

    await config.setPropertyType('Seiten', 'number');
    await config.setPropertyType('tags', 'number');

    expect(config.propertyTypes.get('seiten')).toBe('number');
    expect(JSON.parse(await adapter.read('.mycel/types.json'))).toEqual({
      types: { seiten: 'number' },
    });
    expect(JSON.parse(await adapter.read('.obsidian/types.json'))).toEqual({
      types: { frist: 'date' },
    });
    expect(types).toHaveBeenCalledTimes(1);
    expect(settings).not.toHaveBeenCalled();

    await config.setPropertyType('seiten', null);
    expect(config.propertyTypes.has('seiten')).toBe(false);
  });

  it('folgt types.json, wenn sie sich von außen ändert', async () => {
    const { adapter, config } = await loaded({});
    const types = vi.fn();
    config.onPropertyTypes(types);
    await adapter.write('.obsidian/types.json', JSON.stringify({ types: { frist: 'date' } }));

    expect(await config.handleChanges([{ type: 'create', path: '.obsidian/types.json' }])).toBe(
      true,
    );
    expect(config.propertyTypes.get('frist')).toBe('date');
    expect(types).toHaveBeenCalledTimes(1);
  });
});

describe('VaultConfig: Einstellungen der Kern-Plugins', () => {
  it('layers .mycel/<id>.json over .obsidian/<id>.json', async () => {
    const { config } = await loaded({
      '.obsidian/daily-notes.json': JSON.stringify({ format: 'DD.MM.YYYY', folder: 'Journal' }),
      '.mycel/daily-notes.json': JSON.stringify({ folder: 'Tage' }),
    });
    expect(config.pluginOptions('daily-notes')).toEqual({ format: 'DD.MM.YYYY', folder: 'Tage' });
    expect(config.pluginOptions('templates')).toEqual({});
    expect(config.pluginOptions('unbekannt')).toEqual({});
  });

  it('writes changes only to the own folder and reports them', async () => {
    const { adapter, config } = await loaded({
      '.obsidian/templates.json': JSON.stringify({ folder: 'Vorlagen', dateFormat: 'L' }),
    });
    const listener = vi.fn();
    config.onPluginOptions(listener);
    await config.updatePluginOptions('templates', { folder: 'Muster', timeFormat: 'HH:mm' });
    expect(listener).toHaveBeenCalledWith('templates');
    expect(JSON.parse(await adapter.read('.mycel/templates.json'))).toEqual({
      folder: 'Muster',
      timeFormat: 'HH:mm',
    });
    expect(JSON.parse(await adapter.read('.obsidian/templates.json'))).toEqual({
      folder: 'Vorlagen',
      dateFormat: 'L',
    });

    await config.updatePluginOptions('templates', { folder: undefined });
    expect(config.pluginOptions('templates')).toEqual({
      folder: 'Vorlagen',
      dateFormat: 'L',
      timeFormat: 'HH:mm',
    });
    listener.mockClear();
    await config.updatePluginOptions('templates', { timeFormat: 'HH:mm' });
    expect(listener).not.toHaveBeenCalled();
    await expect(config.updatePluginOptions('canvas', {})).rejects.toThrow('canvas');
  });

  it('rereads plugin files changed on disk', async () => {
    const { adapter, config } = await loaded({});
    const listener = vi.fn();
    config.onPluginOptions(listener);
    await adapter.write('.obsidian/daily-notes.json', JSON.stringify({ autorun: true }));
    expect(config.affects('.obsidian/daily-notes.json')).toBe(true);
    expect(
      await config.handleChanges([{ type: 'create', path: '.obsidian/daily-notes.json' }]),
    ).toBe(true);
    expect(listener).toHaveBeenCalledWith('daily-notes');
    expect(config.pluginOptions('daily-notes')).toEqual({ autorun: true });
    expect(
      await config.handleChanges([{ type: 'update', path: '.obsidian/daily-notes.json' }]),
    ).toBe(false);
  });
});

describe('VaultConfig: Tastenkürzel', () => {
  const bold = { modifiers: ['Mod'], key: 'B' };

  it('legt .mycel/hotkeys.json über .obsidian/hotkeys.json, null hebt einen Eintrag auf', async () => {
    const { config } = await loaded({
      '.obsidian/hotkeys.json': JSON.stringify({
        'a:eins': [bold],
        'a:zwei': [{ modifiers: ['Alt'], key: '2' }],
        'a:leer': [],
      }),
      '.mycel/hotkeys.json': JSON.stringify({ 'a:zwei': null, 'a:drei': [bold] }),
    });
    expect([...config.hotkeys]).toEqual([
      ['a:eins', [bold]],
      ['a:leer', []],
      ['a:drei', [bold]],
    ]);
  });

  it('schreibt nur nach .mycel und merkt sich das Zurücksetzen gegen Obsidians Datei', async () => {
    const { adapter, config } = await loaded({
      '.obsidian/hotkeys.json': JSON.stringify({ 'a:eins': [bold] }),
    });
    const listener = vi.fn();
    config.onHotkeys(listener);

    await config.setHotkeys('a:zwei', [{ modifiers: ['Mod', 'Shift'], key: 'K' }]);
    await config.setHotkeys('a:eins', null);
    await config.setHotkeys('a:zwei', null);

    expect(JSON.parse(await adapter.read('.mycel/hotkeys.json'))).toEqual({ 'a:eins': null });
    expect(JSON.parse(await adapter.read('.obsidian/hotkeys.json'))).toEqual({ 'a:eins': [bold] });
    expect(config.hotkeys.size).toBe(0);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('übergeht unlesbare Kürzel und folgt Änderungen von außen', async () => {
    const { adapter, config } = await loaded({
      '.obsidian/hotkeys.json': JSON.stringify({
        'a:eins': [bold, { modifiers: ['Hyper'], key: 'X' }, { key: '' }, 'B'],
        'a:kaputt': 'Mod+B',
      }),
    });
    expect([...config.hotkeys]).toEqual([['a:eins', [bold]]]);
    const listener = vi.fn();
    config.onHotkeys(listener);
    expect(config.affects('.obsidian/hotkeys.json')).toBe(true);

    await adapter.write('.obsidian/hotkeys.json', JSON.stringify({ 'a:eins': [] }));
    expect(await config.handleChanges([{ type: 'update', path: '.obsidian/hotkeys.json' }])).toBe(
      true,
    );
    expect(config.hotkeys.get('a:eins')).toEqual([]);
    expect(listener).toHaveBeenCalledOnce();
  });
});
