// @vitest-environment jsdom
import {
  MarkdownRenderService,
  MemoryVaultAdapter,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { createEmbeddedCanvas } from './embedded-canvas';

const DRAWING = '# Karte\nInhalt der Karte\n\n# Daten\nRest\n';

async function setup() {
  const adapter = new MemoryVaultAdapter({ 'Zeichnung.md': DRAWING, 'Buch.pdf': '' });
  const vault = new VaultModel(adapter);
  await vault.load();
  const metadataCache = new MetadataIndex(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  workbench.provideMarkdownRenderer(
    new MarkdownRenderService({ vault, metadataCache, postProcessors: workbench.postProcessors }),
  );
  const workspace = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const app = new App(workbench, { vault, metadataCache, workspace, basePath: '/vaults/test' });
  const { canvas } = createEmbeddedCanvas(app, document);
  const file = app.vault.getFileByPath('Zeichnung.md')!;
  return { app, canvas, file };
}

describe('Karten außerhalb eines Canvas', () => {
  it('nennen Datei und Abschnitt samt dem gespeicherten Text', async () => {
    const { canvas, file } = await setup();
    const { child, ...node } = canvas.createFileNode({ file, subpath: '#Karte' });
    expect(node).toBeDefined();
    expect(child.file).toBe(file);
    expect(child.subpath).toBe('#Karte');
    expect(child.viewer).toBeUndefined();
  });

  it('trennen Überschrift und Text so, dass beide zusammen im Dokument stehen', async () => {
    const { canvas, file } = await setup();
    const node = canvas.createFileNode({ file, subpath: '#Karte' });
    node.render();
    await vi.waitFor(() => expect(node.child.lastSavedData).toBe(DRAWING));
    expect(node.child.heading).toBe('# Karte\n');
    expect(node.child.text).toBe('Inhalt der Karte\n\n');
    expect(DRAWING).toContain(node.child.heading + node.child.text);
    canvas.removeNode(node);
  });

  it('hängen den Inhalt der Notiz ohne den Rand einer Einbettung in ihren Rahmen', async () => {
    const { app, canvas, file } = await setup();
    const node = canvas.createFileNode({ file, subpath: '#Karte' });
    node.render();
    await vi.waitFor(() =>
      expect(
        node.containerEl.querySelector(
          '.canvas-node-content.markdown-embed > .markdown-embed-content > .markdown-preview-view',
        )?.textContent,
      ).toContain('Inhalt der Karte'),
    );
    expect(node.containerEl.className).toBe('canvas-node-container');
    expect(node.contentEl.classList.contains('mod-pdf')).toBe(false);

    const pdf = canvas.createFileNode({ file: app.vault.getFileByPath('Buch.pdf')! });
    pdf.render();
    expect(pdf.contentEl.classList.contains('mod-pdf')).toBe(true);
    canvas.removeNode(pdf);
    canvas.removeNode(node);
  });

  it('folgen Änderungen an ihrem Abschnitt, nicht am Rest der Notiz', async () => {
    const { app, canvas, file } = await setup();
    const node = canvas.createFileNode({ file, subpath: '#Karte' });
    const render = vi.spyOn(node, 'render');
    node.render();
    await vi.waitFor(() => expect(node.contentEl.textContent).toContain('Inhalt der Karte'));
    render.mockClear();

    const rest = DRAWING.replace('Rest', 'Anderer Rest');
    await app.vault.modify(file, rest);
    await vi.waitFor(() => expect(node.child.lastSavedData).toBe(rest));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(render).not.toHaveBeenCalled();

    await app.vault.modify(file, rest.replace('Inhalt', 'Neuer Inhalt'));
    await vi.waitFor(() => expect(node.contentEl.textContent).toContain('Neuer Inhalt der Karte'));

    canvas.removeNode(node);
    render.mockClear();
    await app.vault.modify(file, DRAWING);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(render).not.toHaveBeenCalled();
  });

  it('bieten für PDFs den Viewer an, auch bevor eine Seite zu sehen ist', async () => {
    const { app, canvas } = await setup();
    const node = canvas.createFileNode({ file: app.vault.getFileByPath('Buch.pdf')! });
    expect(node.child.viewer?.child.pdfViewer.page).toBeUndefined();
    expect(node.child.text).toBe('');
  });
});
