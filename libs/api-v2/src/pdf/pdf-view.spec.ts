// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLinkOpener } from '../markdown/link-opener';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { PDF_EXTENSION, PDF_VIEW_TYPE, PdfView } from './pdf-view';
import { createFakePdfLibraries } from './testing/fake-pdfjs';

afterEach(() => {
  delete (window as Window & { pdfjsLib?: unknown }).pdfjsLib;
  document.body.replaceChildren();
});

async function setup() {
  const adapter = new MemoryVaultAdapter({ 'Mappe/Buch.pdf': 'pdf:9', 'Notiz.md': '' });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const { libraries, log } = createFakePdfLibraries(document);
  const views = new ViewRegistry();
  views.register(PDF_VIEW_TYPE, (leaf) => new PdfView(leaf, { vault, metadataCache, libraries }));
  views.registerExtensions([PDF_EXTENSION], PDF_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  const openLink = createLinkOpener({ workspace, vault, metadataCache });

  const view = () => {
    const current = workspace.activeLeaf?.view;
    if (!(current instanceof PdfView)) throw new Error('Keine PDF-Ansicht');
    return current;
  };
  const loaded = () => vi.waitFor(() => expect(view().viewer?.pageCount).toBe(9));
  const file = () => vault.getFile('Mappe/Buch.pdf')!;
  return { vault, workspace, openLink, view, loaded, file, log };
}

describe('PdfView', () => {
  it('öffnet PDFs und merkt sich Seite und Zoom im Tab', async () => {
    const { workspace, view, loaded } = await setup();
    await workspace.openFile('Mappe/Buch.pdf');
    await loaded();
    expect(view().getDisplayText()).toBe('Buch');
    expect(view().getState()).toEqual({ file: 'Mappe/Buch.pdf', page: 1, zoom: 'page-width' });
    await workspace.activeLeaf!.setViewState({
      type: PDF_VIEW_TYPE,
      state: { file: 'Mappe/Buch.pdf', page: 4, zoom: 1.5 },
    });
    expect(view().getState()).toEqual({ file: 'Mappe/Buch.pdf', page: 4, zoom: 1.5 });
  });

  it('stellt einen gespeicherten Zustand her', async () => {
    const { workspace, view, loaded } = await setup();
    await workspace.getLeaf().setViewState({
      type: PDF_VIEW_TYPE,
      state: { file: 'Mappe/Buch.pdf', page: 6, zoom: 'page-fit' },
    });
    workspace.setActiveLeaf(workspace.getLeavesOfType(PDF_VIEW_TYPE)[0]!);
    await loaded();
    expect(view().getState()).toMatchObject({ page: 6, zoom: 'page-fit' });
  });

  it('springt bei Links auf die Seite, auch im offenen Dokument', async () => {
    const { openLink, view, loaded, log } = await setup();
    await openLink('Buch.pdf#page=3', 'Notiz.md', false);
    await loaded();
    expect(view().viewer?.page).toBe(3);
    await openLink('Buch.pdf#page=7', 'Notiz.md', false);
    expect(view().viewer?.page).toBe(7);
    await openLink('Buch.pdf', 'Notiz.md', false);
    expect(view().viewer?.page).toBe(7);
    expect(log.sources).toHaveLength(1);
  });

  it('folgt Änderungen, Umbenennen und Löschen der Datei', async () => {
    const { vault, workspace, view, loaded, file, log } = await setup();
    await workspace.openFile('Mappe/Buch.pdf');
    await loaded();
    view().viewer!.goToPage(5);
    await vault.modify(file(), 'pdf:6');
    await vi.waitFor(() => expect(view().viewer?.pageCount).toBe(6));
    expect(view().viewer?.page).toBe(5);
    const renamed = file();
    await vault.rename(renamed, 'Mappe/Band.pdf');
    expect(view().getDisplayText()).toBe('Band');
    expect(view().getState()).toMatchObject({ file: 'Mappe/Band.pdf' });
    await vault.trash(renamed);
    expect(workspace.getLeavesOfType(PDF_VIEW_TYPE)).toEqual([]);
    expect(log.destroyed).toBe(2);
  });

  it('sagt in Klartext, wenn die Datei fehlt', async () => {
    const { workspace, view } = await setup();
    await workspace.openFile('Weg.pdf');
    expect(view().contentEl.textContent).toBe('„Weg.pdf“ gibt es nicht (mehr).');
  });
});
