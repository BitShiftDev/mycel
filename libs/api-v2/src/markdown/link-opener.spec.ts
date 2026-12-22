// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BaseView } from '../views/view';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { createLinkOpener } from './link-opener';

/** Merkt sich Datei und angesprungene Unterpfade, statt einen Editor zu bauen. */
class NoteView extends BaseView {
  file = '';
  readonly revealed: string[] = [];
  getViewType(): string {
    return 'note';
  }
  getDisplayText(): string {
    return this.file;
  }
  override getState(): Record<string, unknown> {
    return { file: this.file };
  }
  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    this.file = String(state['file'] ?? '');
  }
  revealSubpath(subpath: string): void {
    this.revealed.push(subpath);
  }
}

async function setup(
  files: Record<string, string>,
  openInSystem?: (path: string) => Promise<void>,
) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const views = new ViewRegistry();
  views.register('note', (leaf) => new NoteView(leaf));
  views.registerExtensions(['md'], 'note');
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views,
    ...(openInSystem ? { openInSystem } : {}),
  });
  document.body.append(workspace.getLeaf().containerEl);
  const open = createLinkOpener({ workspace, vault, metadataCache });
  const activeView = () => workspace.activeLeaf?.view as NoteView;
  const follow = createLinkOpener({ workspace, vault, metadataCache, follow: true });
  return { adapter, workspace, open, follow, activeView };
}

afterEach(() => document.body.replaceChildren());

describe('createLinkOpener', () => {
  it('öffnet das Ziel nach der Link-Auflösung und springt zum Abschnitt', async () => {
    const { open, activeView } = await setup({ 'Quelle.md': '', 'Ordner/Ziel.md': '# Teil' });
    await open('Ziel#Teil', 'Quelle.md', false);
    expect(activeView().file).toBe('Ordner/Ziel.md');
    expect(activeView().revealed).toEqual(['#Teil']);
  });

  it('öffnet Anhänge ohne Ansicht mit dem Standardprogramm', async () => {
    const openInSystem = vi.fn(async (_path: string) => {});
    const { open, activeView } = await setup(
      { 'Quelle.md': '', 'Anhänge/Bericht.docx': '' },
      openInSystem,
    );
    await open('Bericht.docx', 'Quelle.md', false);
    expect(openInSystem).toHaveBeenCalledWith('Anhänge/Bericht.docx');
    expect(activeView()).not.toBeInstanceOf(NoteView);
  });

  it('legt fehlende Notizen an, auch mit Punkt im Namen', async () => {
    const { open, adapter, activeView } = await setup({ 'Quelle.md': '' });
    await open('Version 1.2', 'Quelle.md', false);
    expect(await adapter.read('Version 1.2.md')).toBe('');
    expect(activeView().file).toBe('Version 1.2.md');
  });

  it('bleibt bei Links nur mit Unterpfad in der Notiz', async () => {
    const { open, workspace, activeView } = await setup({ 'Quelle.md': '# A' });
    await open('Quelle', 'Quelle.md', false);
    const leaf = workspace.activeLeaf;
    await open('#A', 'Quelle.md', 'tab');
    expect(workspace.activeLeaf).toBe(leaf);
    expect(activeView().revealed).toEqual(['#A']);
  });

  it('öffnet Klicks des Nutzers als Spalte daneben, Aufrufe von Plugins nicht', async () => {
    const { open, follow, workspace, activeView } = await setup({
      'Quelle.md': '',
      'Ziel.md': '# Teil',
      'Andere.md': '',
    });
    workspace.setTrailsEnabled(true);
    await open('Quelle', '', false);
    await follow('Ziel#Teil', 'Quelle.md', false);
    expect(workspace.layout.leaves()).toHaveLength(2);
    expect(activeView().revealed).toEqual(['#Teil']);
    await open('Andere', 'Ziel.md', false);
    expect(workspace.layout.leaves()).toHaveLength(2);
    expect(activeView().file).toBe('Andere.md');
  });
});
