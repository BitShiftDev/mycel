import { describe, expect, it, vi } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import { Vault } from '../vault/vault';
import { renameLayoutPaths, SavedWorkspaces } from './saved-workspaces';
import { WorkspaceLayout } from './workspace-layout';

const layoutWith = (file: string) => {
  const layout = WorkspaceLayout.create();
  layout.setViewState(layout.getLeaf(), { type: 'markdown', state: { file } });
  return layout.toJSON();
};

async function setup(files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const saved = new SavedWorkspaces(adapter, { vault, now: () => 42 });
  await saved.load();
  return { adapter, vault, saved };
}

describe('SavedWorkspaces', () => {
  it('speichert, lädt, benennt um und löscht', async () => {
    const { adapter, saved } = await setup();
    expect(saved.save('  Schreiben ', layoutWith('A.md'))).toBeNull();
    saved.save('Lesen', layoutWith('B.md'));
    expect(saved.rename('Lesen', 'Schreiben')).toBe(false);
    expect(saved.rename('Lesen', 'Recherche')).toBe(true);
    await saved.whenSaved();

    const again = new SavedWorkspaces(adapter);
    await again.load();
    expect(again.list().map((item) => item.name)).toEqual(['Recherche', 'Schreiben']);
    expect(again.activeName).toBe('Recherche');

    const removed = again.delete('Recherche')!;
    expect(again.activeName).toBeNull();
    again.put(removed, true);
    expect(again.activeName).toBe('Recherche');
  });

  it('kopiert das Layout beim Speichern', async () => {
    const { saved } = await setup();
    const layout = { state: { file: 'A.md' } };
    saved.save('X', layout);
    layout.state.file = 'B.md';
    expect(saved.get('X')?.layout).toEqual({ state: { file: 'A.md' } });
  });

  it('zieht umbenannte Dateien und Ordner nach', async () => {
    const { vault, saved } = await setup({ 'Alt/A.md': '' });
    saved.save('X', layoutWith('Alt/A.md'));
    await vault.rename(vault.getFolder('Alt')!, 'Neu');
    expect(JSON.stringify(saved.get('X')?.layout)).toContain('"file":"Neu/A.md"');
  });

  it('überschreibt eine unlesbare Datei nicht', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { adapter, saved } = await setup({ '.mycel/workspaces.json': '{kaputt' });
    expect(() => saved.save('X', {})).toThrow(/unlesbar/);
    expect(await adapter.read('.mycel/workspaces.json')).toBe('{kaputt');
    warn.mockRestore();
  });
});

describe('renameLayoutPaths', () => {
  it('ändert nur Pfade im Zustand von Tabs', () => {
    const layout = { path: 'A.md', view: { state: { path: 'A.md', other: 'A.md' } } };
    expect(renameLayoutPaths(layout, 'A.md', 'B.md')).toEqual({
      path: 'A.md',
      view: { state: { path: 'B.md', other: 'A.md' } },
    });
    expect(renameLayoutPaths(layout, 'C.md', 'D.md')).toBeNull();
  });
});
