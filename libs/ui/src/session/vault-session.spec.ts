import { TestBed } from '@angular/core/testing';
import { currentProfile, knownProfiles, loadLanguage, PROFILE_TEMPLATES, t } from '@mycel/i18n';
import type { MarkdownView, Workspace } from '@mycel/api-v2';
import {
  LAYOUT_FILE,
  MemoryVaultAdapter,
  type CloseReport,
  type MetadataParser,
  type OwnProfile,
  type RecentVault,
  type VaultAdapter,
  type VaultChange,
  type VaultMethod,
  VAULT_CHANNELS,
} from '@mycel/core';
import { fileExplorerPlugin } from '../file-explorer/file-explorer-plugin';
import { markdownEditorPlugin } from '../markdown-editor/markdown-editor-plugin';
import { CORE_PLUGINS, type CorePlugin } from './core-plugin';
import { METADATA_PARSER } from './metadata-parser';
import { VAULT_BRIDGE, type VaultBridge } from './vault-bridge';
import { removeOwnProfile, saveOwnProfile } from './own-profiles';
import { saveVaultProfile, storedProfiles, vaultProfiles } from './vault-profile';
import { VaultSession } from './vault-session';

/** Findet nur `[[Ziel]]`; die echte Grammatik liegt außerhalb von `libs/ui` (Schichtgrenzen). */
const linkParser: MetadataParser = {
  parse: async (text) => {
    const position = { start: { line: 0, col: 0, offset: 0 }, end: { line: 0, col: 0, offset: 0 } };
    const links = [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map((match) => ({
      link: match[1] ?? '',
      original: match[0],
      position,
    }));
    return links.length > 0 ? { links } : {};
  },
};

/** Brücke wie im Renderer, aber über einem Speicher-Adapter statt IPC. */
function fakeBridge(adapter: MemoryVaultAdapter, recent: RecentVault[] = []) {
  const listeners: ((changes: VaultChange[]) => void)[] = [];
  const closeHandlers: (() => Promise<CloseReport>)[] = [];
  const opened: string[] = [];
  const modes: string[] = [];
  /** Was der Ordnerdialog nacheinander liefert; danach der Test-Vault. */
  const picks: string[] = [];
  const bridge: VaultBridge = {
    choose: async (mode) => {
      modes.push(mode);
      return picks.shift() ?? '/vaults/Test';
    },
    open: async (path) => {
      opened.push(path);
      if (path === '/vaults/fehlt') throw new Error('Ordner existiert nicht.');
      return { root: path, name: path.split('/').at(-1)! };
    },
    recent: async () => recent,
    forgetRecent: async (path) => {
      recent.splice(
        recent.findIndex((entry) => entry.path === path),
        1,
      );
    },
    restoreRecent: async (vault) => {
      recent.push(vault);
      recent.sort((a, b) => b.openedAt - a.openedAt);
    },
    onCloseRequest: (handler) => {
      closeHandlers.push(handler);
      return () => closeHandlers.splice(closeHandlers.indexOf(handler), 1);
    },
    invoke: async (channel, method, args) => {
      if (channel !== VAULT_CHANNELS.call) throw new Error(`Kanal ${channel}`);
      const fn = adapter[method as VaultMethod] as (...params: unknown[]) => Promise<unknown>;
      return fn.apply(adapter as VaultAdapter, args as unknown[]);
    },
    onChanged: (listener) => {
      listeners.push(listener);
      return () => listeners.splice(listeners.indexOf(listener), 1);
    },
  };
  return {
    bridge,
    opened,
    modes,
    picks,
    /** Wie `closeRequest` vom Main-Prozess: Antwort des Renderers. */
    requestClose: () => closeHandlers[0]!(),
    emit: (changes: VaultChange[]) => listeners.forEach((l) => l(changes)),
  };
}

function setup(files: Record<string, string>, recent: RecentVault[] = []) {
  const adapter = new MemoryVaultAdapter(files);
  const { bridge, emit, opened, modes, picks, requestClose } = fakeBridge(adapter, recent);
  TestBed.configureTestingModule({
    providers: [
      { provide: VAULT_BRIDGE, useValue: bridge },
      { provide: CORE_PLUGINS, useValue: [fileExplorerPlugin, markdownEditorPlugin] },
      { provide: METADATA_PARSER, useValue: linkParser },
    ],
  });
  const session = TestBed.inject(VaultSession);
  const shell = {
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  };
  return { adapter, session, shell, emit, opened, modes, picks, requestClose, bridge };
}

describe('Profil', () => {
  afterEach(async () => {
    localStorage.clear();
    await loadLanguage('de');
  });

  it('ist ohne Wahl „Studium“, und Mycel schreibt dafür nichts in den Vault', async () => {
    const { session, shell, adapter } = setup({ 'a.md': '' });
    await session.open(shell);
    expect(currentProfile().id).toBe('study');
    expect(await adapter.stat('.mycel/profile.json')).toBeNull();
  });

  it('gilt nach der Wahl auf der Startseite für neue Vaults und solche ohne eigenes', async () => {
    const { session, shell, adapter } = setup({});
    session.device.choose('work');
    await session.create(shell);
    expect(currentProfile().id).toBe('work');
    expect(JSON.parse(await adapter.read('.mycel/profile.json'))).toEqual({ profile: 'work' });

    TestBed.resetTestingModule();
    const other = setup({ 'a.md': '' });
    await other.session.open(other.shell);
    expect(currentProfile().id).toBe('work');
    expect(await other.adapter.stat('.mycel/profile.json')).toBeNull();
  });

  it('kommt aus dem Vault, wenn der eines hat, und wechselt beim Neuladen', async () => {
    const { session, shell, adapter, opened } = setup({
      'a.md': 'A',
      '.mycel/profile.json': '{"profile":"study"}',
    });
    session.device.choose('work');
    await session.open(shell);
    expect(currentProfile().id).toBe('study');
    await session.workspace()!.openFile('a.md');

    await adapter.write('.mycel/profile.json', '{"profile":"work"}');
    await session.reopen();
    expect(session.error()).toBeNull();
    expect(opened).toEqual(['/vaults/Test', '/vaults/Test']);
    expect(currentProfile().id).toBe('work');
    expect(session.layout()?.activeFile).toBe('a.md');
  });

  it('sagt dem Vault, dass „Leer“ gilt, auch wenn es nur dieses Gerät gewählt hat', async () => {
    const { session, shell, adapter } = setup({ 'a.md': '' });
    session.device.choose('blank');
    await session.open(shell);
    expect(currentProfile().id).toBe('blank');
    const json = await adapter.read('.mycel/profile.json');
    // Die Wahl bleibt offen: Auf einem anderen Gerät kann derselbe Vault als „Studium“ laufen.
    expect(JSON.parse(json)).toEqual({
      former: { blank: { profile: 'blank', template: 'blank' } },
    });

    const write = vi.spyOn(adapter, 'write');
    await session.reopen();
    expect(write.mock.calls.filter(([path]) => path === '.mycel/profile.json')).toEqual([]);
    session.device.choose('study');
    await session.reopen();
    expect(knownProfiles().map(({ id }) => id)).toEqual(['study', 'work', 'blank']);
  });

  it('öffnet einen Vault auch, wenn sich das nicht vermerken lässt', async () => {
    const { session, shell, adapter } = setup({ 'a.md': '' });
    session.device.choose('blank');
    vi.spyOn(adapter, 'write').mockRejectedValue(new Error('schreibgeschützt'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await session.open(shell);
    expect(session.error()).toBeNull();
    expect(currentProfile().id).toBe('blank');
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  const FILE = '.mycel/profile.json';
  const profiles = {
    baustellen: {
      name: 'Baustellen',
      template: 'work',
      terms: { area: ['Baustelle', 'Baustellen'], notes: 'Bericht' },
    },
    verein: { name: 'Verein', template: 'blank' },
  };
  /** Kennungen der bekannten Profile, sobald ein Vault mit dieser Datei offen ist. */
  const openWith = async (json: object) => {
    TestBed.resetTestingModule();
    const { session, shell, adapter } = setup({ [FILE]: JSON.stringify(json) });
    await session.open(shell);
    const { config } = session.workbench()!;
    const stored = async () => JSON.parse(await adapter.read(FILE)) as Record<string, unknown>;
    return { config, stored, known: knownProfiles().map(({ id }) => id) };
  };

  it('kann ein eigenes sein, und die übrigen bleiben bekannt', async () => {
    const former = {
      k1: { profile: 'baustellen', template: 'work', terms: { notes: 'Vermerk' } },
      k2: { profile: 'alt', template: 'study', terms: { notes: 'Notat' } },
    };
    const { known } = await openWith({ profile: 'work', active: 'baustellen', profiles, former });
    expect(t('calendar.openCourse')).toBe('Baustelle öffnen');
    expect(known).toEqual(['baustellen', 'baustellen', 'study', 'work', 'verein', 'alt']);
    expect(knownProfiles()[1]!.terms).toEqual({ notes: 'Vermerk' });
    // Von Hand eingetragen, ohne die Vorlage noch einmal zu nennen.
    expect((await openWith({ active: 'verein', profiles })).known[0]).toBe('verein');
  });

  it('ist die Vorlage, wenn das eigene fehlt oder eine ältere Version anders gewählt hat', async () => {
    for (const [json, id] of [
      [{ profile: 'work', active: 'weg', profiles }, 'work'],
      [{ profile: 'work', active: 'x', profiles: { x: { template: 'work' } } }, 'work'],
      [{ profile: 'study', active: 'baustellen', profiles }, 'study'],
      [{ active: 'weg' }, 'study'],
    ] as const) {
      expect((await openWith(json)).known[0]).toBe(id);
    }
  });

  it('wechselt zwischen eigenen und Vorlagen und behält alles andere in der Datei', async () => {
    const { config, stored } = await openWith({ profile: 'study', profiles, neu: 1 });
    await saveVaultProfile(config, 'baustellen');
    expect(await stored()).toEqual({ profile: 'work', active: 'baustellen', profiles, neu: 1 });
    await saveVaultProfile(config, 'study');
    expect(await stored()).toEqual({ profile: 'study', profiles, neu: 1 });
    await expect(saveVaultProfile(config, 'weg')).rejects.toThrow('weg');
    expect(await stored()).toEqual({ profile: 'study', profiles, neu: 1 });
  });

  it('merkt sich beim Ändern die bisherigen Begriffe, jede Fassung einmal', async () => {
    const { config, stored } = await openWith({ profile: 'work', active: 'baustellen', profiles });
    const read = () => storedProfiles(config);
    const [{ profile }] = read().own as [OwnProfile, OwnProfile];
    const rename = (notes: string, name = 'Baustellen') =>
      saveOwnProfile(
        config,
        { name, profile: { ...profile, terms: { ...profile.terms, notes } } },
        false,
      );
    await rename('Bericht', 'Bau');
    expect(await stored()).not.toHaveProperty('former');
    await rename('Vermerk');
    await rename('Bericht');
    await rename('Vermerk');
    expect(read().former.map(({ id, terms }) => [id, terms?.notes])).toEqual([
      ['baustellen', 'Bericht'],
      ['baustellen', 'Vermerk'],
    ]);
    const { former, ...rest } = await stored();
    expect(Object.keys(former as object).every((key) => /^[a-z]/.test(key))).toBe(true);
    expect(rest).toMatchObject({
      profile: 'work',
      active: 'baustellen',
      profiles: { baustellen: { terms: { area: ['Baustelle', 'Baustellen'], notes: 'Vermerk' } } },
    });
    expect(vaultProfiles(config, null).current.terms?.notes).toBe('Vermerk');
  });

  it('merkt sich auch bisherige eigene Spalten', async () => {
    const start = { name: 'Büro', template: 'work', columns: { c1: 'Rechnung' }, views: ['x'] };
    const { config, stored } = await openWith({ profile: 'work', profiles: { buero: start } });
    const [{ name, profile }] = storedProfiles(config).own as [OwnProfile];
    await saveOwnProfile(config, { name: 'Office', profile }, false);
    expect(await stored()).not.toHaveProperty('former');
    const columns = { c1: 'Beleg' };
    await saveOwnProfile(config, { name, profile: { ...profile, columns } }, false);
    expect(storedProfiles(config).former).toMatchObject([
      { id: 'buero', columns: { c1: 'Rechnung' } },
    ]);
    expect((await stored())['profiles']).toEqual({ buero: { ...start, columns } });

    // Eine Kopie nimmt alles mit, auch was diese Version nicht kennt.
    const copy = { name: 'Kopie', profile: { ...profile, id: 'kopie' } };
    await saveOwnProfile(config, copy, true, start);
    expect((await stored())['profiles']).toMatchObject({ kopie: { ...start, name: 'Kopie' } });
  });

  it('legt ein neues Profil an und wählt es', async () => {
    const { config, stored } = await openWith({ profile: 'study', profiles, neu: 1 });
    const profile = { ...PROFILE_TEMPLATES.blank, id: 'chor', terms: { notes: 'Notat' } };
    await saveOwnProfile(config, { name: 'Chor', profile }, true);
    const chor = { name: 'Chor', template: 'blank', terms: { notes: 'Notat' } };
    expect(await stored()).toEqual({
      profile: 'blank',
      active: 'chor',
      profiles: { ...profiles, chor },
      neu: 1,
    });
  });

  it('löscht ein Profil, behält seine Begriffe und stellt es wieder her', async () => {
    const { config, stored } = await openWith({ profile: 'work', active: 'baustellen', profiles });
    const undo = await removeOwnProfile(config, 'baustellen', true);
    const { former, ...left } = await stored();
    expect(left).toEqual({ profile: 'work', profiles: { verein: profiles.verein } });
    expect(Object.values(former as object)).toMatchObject([{ terms: { notes: 'Bericht' } }]);
    // Der Vault lädt dazwischen neu, die Konfiguration ist dann eine andere.
    const later = await openWith(await stored());
    expect(later.known).toEqual(['work', 'study', 'verein', 'baustellen']);
    await undo(later.config);
    const restored = await later.stored();
    expect(restored).toMatchObject({ profile: 'work', active: 'baustellen', profiles });
    expect(Object.keys(restored['profiles'] as object)).toEqual(['baustellen', 'verein']);
  });

  it('behält beim Zurücknehmen, was inzwischen gewählt ist', async () => {
    const { config, stored } = await openWith({ profile: 'blank', active: 'verein', profiles });
    const undo = await removeOwnProfile(config, 'verein', true);
    // Ab hier gilt „Leer“ selbst; seine Wörter bleiben auch nach einem Wechsel bekannt.
    expect(vaultProfiles(config, null).current.id).toBe('blank');
    await saveVaultProfile(config, 'study');
    expect(storedProfiles(config).former.map(({ id }) => id)).toEqual(['blank', 'verein']);
    await undo(config);
    expect(await stored()).toMatchObject({ profile: 'study', profiles });
    expect(vaultProfiles(config, null).current.id).toBe('study');
  });

  it('kennt „Leer“ weiter, wenn danach ein anderes gilt', async () => {
    const { config, stored, known } = await openWith({ profile: 'work' });
    expect(known).toEqual(['work', 'study']);
    await saveVaultProfile(config, 'blank');
    expect(await stored()).toMatchObject({ profile: 'blank' });
    await saveVaultProfile(config, 'work');
    expect((await openWith(await stored())).known).toEqual(['work', 'study', 'blank']);
  });

  describe('als Vorlage auf dem Gerät', () => {
    const { baustellen } = profiles;
    const start = (files: Record<string, string> = {}) => {
      TestBed.resetTestingModule();
      const { session, shell, adapter } = setup(files);
      const stored = async () => JSON.parse(await adapter.read(FILE)) as Record<string, unknown>;
      return { session, shell, stored, device: session.device };
    };

    it('gibt einem neuen Vault eine eigene Kopie, ohne die Wahl des Geräts zu ändern', async () => {
      start().device.save('baustellen', { ...baustellen, neu: 1 });
      const { session, shell, stored, device } = start();
      expect(device.saved().map(({ name }) => name)).toEqual(['Baustellen']);
      await session.create(shell, 'baustellen');
      expect(t('calendar.openCourse')).toBe('Baustelle öffnen');
      expect(await stored()).toEqual({
        profile: 'work',
        active: 'baustellen',
        // Schlüssel einer neueren Version gehen nicht verloren.
        profiles: { baustellen: { ...baustellen, neu: 1 } },
      });
      expect(device.chosen()).toBeNull();
    });

    it('gilt nach der Wahl für neue Vaults; eine gelöschte zählt nicht mehr', async () => {
      const first = start();
      const undo = first.device.save('baustellen', baustellen);
      first.device.choose('baustellen');
      await first.session.create(first.shell);
      expect(await first.stored()).toMatchObject({ profile: 'work', active: 'baustellen' });

      undo();
      const second = start();
      await second.session.create(second.shell);
      expect(second.session.error()).toBeNull();
      expect(currentProfile().id).toBe('study');
    });

    it('steht auch in einem Vault ohne eigene Wahl und gilt dort weiter, wenn sie fehlt', async () => {
      const { session, shell, stored, device } = start({ 'a.md': '' });
      device.save('baustellen', baustellen);
      device.choose('baustellen');
      await session.open(shell);
      expect(await stored()).toEqual({ profiles: { baustellen } });
      device.save('baustellen', undefined);
      await session.reopen();
      expect(currentProfile().id).toBe('baustellen');

      // Löschen im Vault: Danach gilt die Vorlage, nicht noch einmal die Wahl des Geräts.
      device.save('baustellen', baustellen);
      const { config } = session.workbench()!;
      const undo = await removeOwnProfile(config, 'baustellen', true);
      expect(session.profilesOf(config).current.id).toBe('work');
      await undo(config);
      expect(session.profilesOf(config).current.id).toBe('baustellen');
    });

    it('ändert die Fassung im Vault nicht', async () => {
      const files = { [FILE]: JSON.stringify({ profiles }) };
      const { session, shell, stored, device } = start(files);
      device.save('baustellen', { ...baustellen, terms: { notes: 'Vermerk' } });
      device.choose('baustellen');
      await session.open(shell);
      expect(currentProfile().terms?.notes).toBe('Bericht');
      expect(await stored()).toEqual({ profiles });
    });

    it('übergeht einen kaputten Speicher', () => {
      for (const text of ['{', '[]', 'null', '{"x":{"template":"work"}}']) {
        localStorage.setItem('mycel.profiles', text);
        expect(start().device.saved()).toEqual([]);
      }
    });
  });
});

describe('VaultSession', () => {
  it('creates a vault through the same dialog, asking for the create mode', async () => {
    const { session, shell, modes, picks } = setup({ 'a.md': '# A' });
    picks.push('/vaults/Alt', '/vaults/Test');

    await session.open(shell);
    await session.create(shell);

    expect(modes).toEqual(['open', 'create']);
    expect(session.error()).toBeNull();
    expect(session.info()?.name).toBe('Test');
  });

  it('beginnt neue Vaults mit der neuen Oberfläche', async () => {
    const { session, shell, picks } = setup({ 'a.md': '# A' });
    picks.push('/vaults/Neu');
    await session.create(shell);
    expect(session.workbench()?.appearance.settings.design).toBe('mycel');
  });

  it('lässt einem bestehenden Vault sein Aussehen, auch wenn er beim Anlegen gewählt wird', async () => {
    const { session, shell, picks } = setup({ '.obsidian/app.json': '{}' });
    picks.push('/vaults/Alt');
    await session.create(shell);
    expect(session.workbench()?.appearance.settings.design).toBe('classic');
  });

  it('saves the open note into the old vault before the next one opens', async () => {
    const { session, shell, adapter, bridge } = setup({ 'a.md': 'A' });
    await session.open(shell, '/vaults/Alt');
    const leaf = await session.workspace()!.openFile('a.md');
    (leaf.view as unknown as MarkdownView).editorView.dispatch({
      changes: { from: 1, insert: ' neu' },
    });
    const open = bridge.open;
    let savedBeforeSwitch = '';
    vi.spyOn(bridge, 'open').mockImplementation(async (path) => {
      savedBeforeSwitch = await adapter.read('a.md');
      return open(path);
    });

    await session.open(shell, '/vaults/Neu');

    expect(savedBeforeSwitch).toBe('A neu');
    expect(session.info()?.name).toBe('Neu');
  });

  it('stays in the old vault when a note cannot be saved before switching', async () => {
    const { session, shell, adapter } = setup({ 'a.md': 'A' });
    await session.open(shell, '/vaults/Alt');
    const leaf = await session.workspace()!.openFile('a.md');
    (leaf.view as unknown as MarkdownView).setViewData('neu');
    const write = adapter.write.bind(adapter);
    vi.spyOn(adapter, 'write').mockImplementation(async (path, data) => {
      if (path === 'a.md') throw new Error('Platte voll');
      return write(path, data);
    });

    await session.open(shell, '/vaults/Neu');

    expect(session.info()?.name).toBe('Alt');
    expect(session.error()).toContain('Der Vault bleibt geöffnet.');
  });

  it('returns to the old vault when the next one cannot be opened', async () => {
    const { session, shell } = setup({ 'a.md': 'A' });
    await session.open(shell, '/vaults/Alt');

    await session.open(shell, '/vaults/fehlt');

    expect(session.info()?.name).toBe('Alt');
    expect(session.error()).toContain('Ordner existiert nicht.');
  });

  it('leaves the vault alone when its own folder is chosen again', async () => {
    const { session, shell, opened } = setup({});
    await session.open(shell);
    const workspace = session.workspace();

    await session.open(shell);

    expect(opened).toEqual(['/vaults/Test']);
    expect(session.workspace()).toBe(workspace);
  });

  it('opens a vault with the file explorer in the left sidebar', async () => {
    const { session, shell } = setup({ 'a.md': '# A' });

    await session.open(shell);

    expect(session.error()).toBeNull();
    expect(session.info()?.name).toBe('Test');
    expect(session.vault()?.getFile('a.md')).not.toBeNull();
    const layout = session.layout();
    expect(layout?.left.children[0]).toMatchObject({
      kind: 'tabs',
      leaves: [{ viewType: 'file-explorer', title: 'Dateien' }],
    });
  });

  it('opens notes and saves the layout into its own folder', async () => {
    const { session, shell, adapter } = setup({ 'Ordner/b.md': 'Hallo' });
    await session.open(shell);

    const leaf = await session.workspace()!.openFile('Ordner/b.md');
    expect(leaf.containerEl.querySelector('.markdown-source-view .cm-content')?.textContent).toBe(
      'Hallo',
    );
    expect(session.layout()?.activeFile).toBe('Ordner/b.md');

    await session.close();
    const saved = JSON.parse(await adapter.read(LAYOUT_FILE));
    expect(JSON.stringify(saved.main)).toContain('"file":"Ordner/b.md"');
    expect(session.layout()).toBeNull();
  });

  it('remembers the last active note until the vault closes', async () => {
    const { session, shell } = setup({ 'a.md': 'A', 'b.md': 'B' });
    await session.open(shell);
    expect(session.lastActiveFile()).toBeNull();

    await session.workspace()!.openFile('a.md');
    await session.workspace()!.openFile('b.md');
    expect(session.lastActiveFile()).toBe('b.md');

    await session.close();
    expect(session.lastActiveFile()).toBeNull();
  });

  it('clears the open error once the next note opens, but keeps other errors', async () => {
    const { session, shell, adapter } = setup({ 'a.md': 'A', 'kaputt.md': 'X' });
    await session.open(shell);
    const read = adapter.read.bind(adapter);
    vi.spyOn(adapter, 'read').mockImplementation(async (path) => {
      if (path === 'kaputt.md') throw new Error('Lesefehler');
      return read(path);
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await session
      .workspace()!
      .openFile('kaputt.md')
      .catch(() => undefined);
    expect(session.error()).toContain('Lesefehler');

    await session.workspace()!.openFile('a.md');
    expect(session.error()).toBeNull();

    session.error.set('Layout konnte nicht gespeichert werden: voll');
    await session.workspace()!.openFile('a.md');
    expect(session.error()).toContain('Layout konnte nicht gespeichert werden');
  });

  it('restores the saved layout on the next start', async () => {
    const first = setup({ 'a.md': 'A' });
    await first.session.open(first.shell);
    await first.session.workspace()!.openFile('a.md');
    await first.session.close();
    const saved = await first.adapter.read(LAYOUT_FILE);

    TestBed.resetTestingModule();
    const second = setup({ 'a.md': 'A', [LAYOUT_FILE]: saved });
    await second.session.open(second.shell);

    expect(second.session.layout()?.activeFile).toBe('a.md');
    expect(second.session.workspace()!.getLeavesOfType('file-explorer')).toHaveLength(1);
  });

  it('follows changes on disk', async () => {
    const { session, shell, adapter, emit } = setup({});
    await session.open(shell);
    const version = session.treeVersion();

    await adapter.write('neu.md', '');
    emit([{ type: 'create', path: 'neu.md' }]);
    await vi.waitFor(() => expect(session.vault()?.getFile('neu.md')).not.toBeNull());

    expect(session.treeVersion()).toBeGreaterThan(version);
  });

  it('indexes notes in the background and follows edits', async () => {
    const { session, shell } = setup({ 'a.md': '[[b]]', 'b.md': '' });
    await session.open(shell);

    const cache = session.metadataCache()!;
    await cache.whenIdle();
    await vi.waitFor(() => expect(session.indexing()).toBe(false));
    expect(cache.resolvedLinks['a.md']).toEqual({ 'b.md': 1 });

    const vault = session.vault()!;
    await vault.modify(vault.getFile('b.md')!, '[[a]] [[neu]]');
    await cache.whenIdle();
    expect(cache.resolvedLinks['b.md']).toEqual({ 'a.md': 1 });
    expect(cache.unresolvedLinks['b.md']).toEqual({ neu: 1 });
  });

  it('closes core plugins in reverse order while the workspace still exists', async () => {
    const calls: string[] = [];
    const probe = (id: string): CorePlugin => {
      let workspace: Workspace | null = null;
      return {
        id,
        load: (context) => calls.push(`load ${id} ${context.info.root}`),
        onLayoutReady: (ready) => {
          workspace = ready;
        },
        onClose: () => {
          calls.push(`close ${id} ${workspace?.getLeavesOfType('file-explorer').length}`);
        },
      };
    };
    const adapter = new MemoryVaultAdapter({});
    TestBed.configureTestingModule({
      providers: [
        { provide: VAULT_BRIDGE, useValue: fakeBridge(adapter).bridge },
        { provide: CORE_PLUGINS, useValue: [fileExplorerPlugin, probe('a'), probe('b')] },
        { provide: METADATA_PARSER, useValue: linkParser },
      ],
    });
    const session = TestBed.inject(VaultSession);
    await session.open({
      ribbonEl: document.createElement('div'),
      statusBarEl: document.createElement('div'),
    });

    await session.close();

    expect(calls).toEqual(['load a /vaults/Test', 'load b /vaults/Test', 'close b 1', 'close a 1']);
  });

  it('meldet internen Plugins das Beenden vor dem Schließen, nicht beim Wechsel des Vaults', async () => {
    const calls: string[] = [];
    const probe: CorePlugin = {
      id: 'probe',
      load: () => calls.push('load'),
      onQuit: async () => {
        calls.push('quit');
        throw new Error('kaputt');
      },
      onClose: () => void calls.push('close'),
    };
    const adapter = new MemoryVaultAdapter({});
    const fake = fakeBridge(adapter);
    TestBed.configureTestingModule({
      providers: [
        { provide: VAULT_BRIDGE, useValue: fake.bridge },
        { provide: CORE_PLUGINS, useValue: [probe] },
        { provide: METADATA_PARSER, useValue: linkParser },
      ],
    });
    const session = TestBed.inject(VaultSession);
    const shell = {
      ribbonEl: document.createElement('div'),
      statusBarEl: document.createElement('div'),
    };
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await session.open(shell);
    await session.close();
    expect(calls).toEqual(['load', 'close']);
    await session.open(shell);
    await expect(fake.requestClose()).resolves.toEqual({});
    expect(calls).toEqual(['load', 'close', 'load', 'quit', 'close']);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('starts fresh when the saved layout is broken', async () => {
    const { session, shell } = setup({ [LAYOUT_FILE]: '{ kaputt' });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await session.open(shell);

    expect(session.error()).toBeNull();
    expect(session.layout()?.main.children).toHaveLength(1);
  });
  describe('last vault', () => {
    // Entfernen zeigt einen Hinweis; er soll nicht in den nächsten Test hinüberreichen.
    afterEach(() => document.querySelector('.notice-container')?.remove());

    const entry = (path: string, openedAt: number): RecentVault => ({
      path,
      name: path,
      openedAt,
    });

    it('opens the most recently used vault on start', async () => {
      const { session, shell, opened } = setup({ 'a.md': 'A' }, [
        entry('/vaults/neu', 2),
        entry('/vaults/alt', 1),
      ]);

      await session.openLast(shell);

      expect(opened).toEqual(['/vaults/neu']);
      expect(session.info()?.root).toBe('/vaults/neu');
    });

    it('skips an entry whose folder is gone and opens the next one', async () => {
      const { session, shell, opened } = setup({ 'a.md': 'A' }, [
        { ...entry('/vaults/weg', 3), exists: false },
        { ...entry('/vaults/da', 2), exists: true },
        entry('/vaults/alt', 1),
      ]);

      await session.openLast(shell);

      expect(opened).toEqual(['/vaults/da']);
      expect(session.error()).toBeNull();
    });

    it('stays on the start page without a banner when every folder is gone', async () => {
      const { session, shell, opened } = setup({}, [
        { ...entry('/vaults/a', 2), exists: false },
        { ...entry('/vaults/b', 1), exists: false },
      ]);

      await session.openLast(shell);

      // Die Karten sagen selbst „Ordner nicht gefunden“; ein Banner wäre dieselbe Meldung doppelt.
      expect(opened).toEqual([]);
      expect(session.error()).toBeNull();
      expect(session.info()).toBeNull();
    });

    it('treats an entry without a verdict as present', async () => {
      const { session, shell, opened } = setup({}, [entry('/vaults/netz', 1)]);

      await session.openLast(shell);

      expect(opened).toEqual(['/vaults/netz']);
    });

    it('names the folder that is opening while it opens, and reads the list again after', async () => {
      const { session, shell, bridge } = setup({ 'a.md': 'A' }, [entry('/vaults/a', 1)]);
      let reads = 0;
      const recent = bridge.recent.bind(bridge);
      bridge.recent = async () => (reads++, recent());
      const seen: (string | null)[] = [];
      const open = bridge.open.bind(bridge);
      bridge.open = async (path) => {
        seen.push(session.openingPath());
        return open(path);
      };

      await session.open(shell, '/vaults/a');

      expect(seen).toEqual(['/vaults/a']);
      expect(session.openingPath()).toBeNull();
      expect(session.opening()).toBe(false);
      expect(reads).toBe(1);
    });

    it('reads the list again after a failed open, so a vanished folder shows up', async () => {
      const { session, shell, bridge } = setup({}, [entry('/vaults/fehlt', 1)]);
      bridge.recent = async () => [{ ...entry('/vaults/fehlt', 1), exists: false }];

      await session.open(shell, '/vaults/fehlt');

      expect(session.error()).toContain('existiert nicht');
      expect(session.openingPath()).toBeNull();
      expect(session.recent()[0]?.exists).toBe(false);
    });

    it('stays on the start page when no vault was used before', async () => {
      const { session, shell, opened } = setup({});

      await session.openLast(shell);

      expect(opened).toEqual([]);
      expect(session.info()).toBeNull();
    });

    it('lists the recent vaults and lets the user drop one', async () => {
      const { session } = setup({}, [entry('/vaults/a', 2), entry('/vaults/b', 1)]);
      await session.openLast({
        ribbonEl: document.createElement('div'),
        statusBarEl: document.createElement('div'),
      });
      expect(session.recent().map((vault) => vault.path)).toEqual(['/vaults/a', '/vaults/b']);

      await session.forgetRecent('/vaults/b');

      expect(session.recent().map((vault) => vault.path)).toEqual(['/vaults/a']);
    });

    it('offers to undo dropping a vault and puts it back where it was', async () => {
      const { session } = setup({}, [entry('/vaults/a', 2), entry('/vaults/b', 1)]);
      await session.openLast({
        ribbonEl: document.createElement('div'),
        statusBarEl: document.createElement('div'),
      });

      await session.forgetRecent('/vaults/a');
      const notice = [...document.querySelectorAll<HTMLElement>('.notice')].find((el) =>
        el.textContent?.includes('aus der Liste entfernt'),
      );
      expect(notice?.textContent).toContain('„/vaults/a“ aus der Liste entfernt');
      expect(session.recent().map((vault) => vault.path)).toEqual(['/vaults/b']);

      notice!.querySelector<HTMLButtonElement>('button')!.click();

      await vi.waitFor(() =>
        expect(session.recent().map((vault) => vault.path)).toEqual(['/vaults/a', '/vaults/b']),
      );
    });
  });

  describe('closing the window', () => {
    it('saves the layout and unsaved text before it reports ready', async () => {
      const { session, shell, adapter, requestClose } = setup({ 'a.md': 'alt' });
      await session.open(shell);
      const leaf = await session.workspace()!.openFile('a.md');
      // Direkt nach der Eingabe: weder der 2-s-Takt des Editors noch die Layout-Verzögerung sind um.
      (leaf.view as unknown as MarkdownView).setViewData('neu');

      await expect(requestClose()).resolves.toEqual({});

      expect(await adapter.read('a.md')).toBe('neu');
      expect(await adapter.read(LAYOUT_FILE)).toContain('"file": "a.md"');
      expect(session.info()).toBeNull();
    });

    it('keeps the vault open and reports the error when the layout cannot be saved', async () => {
      const { session, shell, adapter, requestClose } = setup({ 'a.md': 'A' });
      await session.open(shell);
      await session.workspace()!.openFile('a.md');
      vi.spyOn(adapter, 'write').mockRejectedValue(new Error('Platte voll'));

      const report = await requestClose();

      expect(report.error).toContain('Platte voll');
      expect(session.info()).not.toBeNull();
    });

    it('keeps the vault open when a note cannot be saved and names it', async () => {
      const { session, shell, adapter, requestClose } = setup({ 'a.md': 'alt' });
      await session.open(shell);
      const leaf = await session.workspace()!.openFile('a.md');
      // Scheitern soll nur die Notiz, nicht das Layout.
      (leaf.view as unknown as MarkdownView).setViewData('neu');
      const write = adapter.write.bind(adapter);
      vi.spyOn(adapter, 'write').mockImplementation(async (path, data) => {
        if (path === 'a.md') throw new Error('Platte voll');
        return write(path, data);
      });

      const report = await requestClose();

      expect(report.error).toContain('„a.md“');
      expect(report.error).toContain('Platte voll');
      expect(session.info()).not.toBeNull();
      expect((leaf.view as unknown as MarkdownView).getViewData()).toBe('neu');
    });

    it('reports ready even when no vault is open', async () => {
      const { requestClose } = setup({});

      await expect(requestClose()).resolves.toEqual({});
    });
  });
});
