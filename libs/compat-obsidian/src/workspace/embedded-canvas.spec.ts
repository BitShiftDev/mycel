// @vitest-environment jsdom
import {
  MarkdownRenderService,
  MemoryVaultAdapter,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { createEmbeddedCanvas } from './embedded-canvas';
import { saveNoteCardsIn } from './note-card-editor';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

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
  return { adapter, app, canvas, file, vault };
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

describe('Notizen auf Karten bearbeiten', () => {
  type Setup = Awaited<ReturnType<typeof setup>>;

  async function edit({ canvas, file }: Setup, subpath = '#Karte') {
    const node = canvas.createFileNode({ file, subpath });
    document.body.replaceChildren(node.containerEl);
    node.render();
    await vi.waitFor(() => expect(node.contentEl.textContent).toContain('Inhalt der Karte'));
    node.startEditing();
    await vi.waitFor(() => expect(node.child.editor).toBeDefined());
    return { node, editor: node.child.editor! };
  }

  it('gilt für Notizen, nicht für andere Dateien', async () => {
    const { app, canvas, file } = await setup();
    expect(canvas.createFileNode({ file }).isEditable()).toBe(true);
    const pdf = canvas.createFileNode({ file: app.vault.getFileByPath('Buch.pdf')! });
    expect(pdf.isEditable()).toBe(false);
  });

  it('zeigt nur den Text des Abschnitts und speichert ihn an seine Stelle', async () => {
    const context = await setup();
    const { node, editor } = await edit(context);
    expect(editor.getValue()).toBe('Inhalt der Karte');
    await vi.waitFor(() =>
      expect(node.contentEl.querySelector('.mycel-card-heading h1')?.textContent).toBe('Karte'),
    );
    // Excalidraw sucht von hier aus den Rahmen, um das Thema der Zeichnung zu setzen.
    const { containerEl } = editor as unknown as { containerEl: HTMLElement };
    expect(containerEl.parentElement?.parentElement).toBe(node.containerEl);

    editor.setValue('Neu\n\n## Unterpunkt');
    node.child.showPreview();
    await vi.waitFor(() => expect(node.child.editor).toBeUndefined());
    expect(await context.app.vault.read(context.file)).toBe(
      '# Karte\nNeu\n\n## Unterpunkt\n\n# Daten\nRest\n',
    );
    await vi.waitFor(() => expect(node.contentEl.textContent).toContain('Unterpunkt'));
    expect(node.contentEl.querySelector('.cm-editor')).toBeNull();
    context.canvas.removeNode(node);
  });

  it('behält, was andere inzwischen in die Datei schreiben', async () => {
    const context = await setup();
    const conflict = vi.fn();
    context.vault.onConflict(conflict);
    const { node, editor } = await edit(context);
    editor.setValue('Meine Fassung');

    const other = `---\nneu: 1\n---\n${DRAWING.replace('Rest', 'Andere Daten')}`;
    await context.app.vault.modify(context.file, other);
    await vi.waitFor(async () =>
      expect(await context.app.vault.read(context.file)).toBe(
        other.replace('Inhalt der Karte', 'Meine Fassung'),
      ),
    );
    expect(editor.getValue()).toBe('Meine Fassung');

    // Ohne eigene Änderung übernimmt der Editor die andere Fassung seines Abschnitts.
    await context.app.vault.modify(context.file, other.replace('Inhalt der Karte', 'Von außen'));
    await vi.waitFor(() => expect(editor.getValue()).toBe('Von außen'));
    editor.setValue('Zuletzt ich');
    context.canvas.removeNode(node);
    await vi.waitFor(async () =>
      expect(await context.app.vault.read(context.file)).toBe(
        other.replace('Inhalt der Karte', 'Zuletzt ich'),
      ),
    );
    expect(conflict).not.toHaveBeenCalled();
  });

  it('lässt den Editor offen, wenn das Speichern scheitert', async () => {
    const context = await setup();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { node, editor } = await edit(context);
    editor.setValue('Neu');
    const write = vi.spyOn(context.adapter, 'write').mockRejectedValue(new Error('voll'));
    node.child.showPreview();
    await vi.waitFor(() => expect(document.querySelector('.notice')).not.toBeNull());
    expect(node.child.editor?.getValue()).toBe('Neu');

    write.mockRestore();
    node.child.showPreview();
    await vi.waitFor(() => expect(node.child.editor).toBeUndefined());
    expect(await context.app.vault.read(context.file)).toContain('# Karte\nNeu\n');
    expect(document.querySelector('.notice')).toBeNull();
    context.canvas.removeNode(node);
  });

  it('öffnet nichts mehr, wenn das Bearbeiten vorher endet', async () => {
    const context = await setup();
    const node = context.canvas.createFileNode({ file: context.file, subpath: '#Karte' });
    node.startEditing();
    node.child.showPreview();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(node.child.editor).toBeUndefined();
  });

  it('speichert offene Karten mit der View, in der sie liegen', async () => {
    const context = await setup();
    const { node, editor } = await edit(context);
    editor.setValue('Noch offen');
    await saveNoteCardsIn(document.createElement('div'));
    expect(await context.app.vault.read(context.file)).toBe(DRAWING);
    await saveNoteCardsIn(document.body);
    expect(await context.app.vault.read(context.file)).toContain('Noch offen');
    context.canvas.removeNode(node);
  });
});
