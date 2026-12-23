// @vitest-environment jsdom
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { MemoryVaultAdapter, MetadataCache, Vault, type VaultFile } from '@mycel/core';
import { extractMetadata, mycelMarkdownLanguage } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry } from '../markdown/post-processors';
import {
  buildEmbedPreviews,
  embedPreview,
  refreshEmbedPreviews,
  type EmbedPreviewContext,
} from './embed-preview';

/** Bild in einem Ordner mit Leerzeichen und Punkt, wie ihn Studienunterlagen oft haben. */
const IMAGE = 'images/3. Semester/Projektmanagement/Kontrollfragen Übersicht.png';

async function contextOf(
  files: Record<string, string> = { 'Notiz.md': '', [IMAGE]: '' },
): Promise<EmbedPreviewContext & { vault: Vault; metadataCache: MetadataCache }> {
  const vault = new Vault(new MemoryVaultAdapter(files));
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const renderer = new MarkdownRenderService({
    vault,
    metadataCache,
    postProcessors: new PostProcessorRegistry(),
    resourceUrl: async (file: VaultFile) => ({ url: `test://${file.path}` }),
  });
  return {
    renderer,
    sourcePath: () => 'Notiz.md',
    hoverParent: { hoverPopover: null },
    vault,
    metadataCache,
  };
}

/** Zustand mit Cursor an der Stelle von `|` im Text. */
function stateOf(textWithCursor: string): EditorState {
  const cursor = textWithCursor.indexOf('|');
  const doc = textWithCursor.replace('|', '');
  const state = EditorState.create({
    doc,
    selection: EditorSelection.cursor(cursor),
    extensions: mycelMarkdownLanguage(),
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state;
}

/** Ersetzte Bereiche als Text, Darstellungen unter dem Quelltext als `unter <Zeilenende>`. */
function previews(state: EditorState, context: EmbedPreviewContext): string[] {
  const result: string[] = [];
  buildEmbedPreviews(state, context).between(0, state.doc.length, (from, to) => {
    result.push(from === to ? `unter ${to}` : state.sliceDoc(from, to));
  });
  return result;
}

function editorWith(doc: string, context: EmbedPreviewContext): EditorView {
  const parent = document.createElement('div');
  document.body.append(parent);
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      selection: EditorSelection.cursor(0),
      extensions: [mycelMarkdownLanguage(), embedPreview(context)],
    }),
  });
}

afterEach(() => document.body.replaceChildren());

describe('Einbettungen in der Live Preview', () => {
  it('ersetzt Absätze aus Einbettungen, Einbettungen im Text bleiben Quelltext', async () => {
    const context = await contextOf();
    const text =
      '|Text\n\n![[Bild.png]]\n\n![[a.png]]\n![[b.png|200]]\n\nSiehe ![[c.png]] hier\n\n- ![[d.png]]';
    expect(previews(stateOf(text), context)).toEqual([
      '![[Bild.png]]',
      '![[a.png]]\n![[b.png|200]]',
    ]);
  });

  it('zeigt auch Bilder in Markdown-Schreibweise', async () => {
    const context = await contextOf({ 'Notiz.md': '', 'Bild.png': '' });
    const text = '|Text\n\n![Alt](Bild.png)\n![[Bild.png]]\n\nSiehe ![Alt](Bild.png) hier';
    expect(previews(stateOf(text), context)).toEqual(['![Alt](Bild.png)\n![[Bild.png]]']);
    const view = editorWith('Text\n\n![Alt](Bild.png)', context);
    await vi.waitFor(() =>
      expect(view.dom.querySelector('.cm-preview-embed img')?.getAttribute('src')).toBe(
        'test://Bild.png',
      ),
    );
    view.destroy();
  });

  it('zeigt beim Bearbeiten den Quelltext und die Darstellung darunter', async () => {
    const context = await contextOf();
    const text = 'Text\n\n![[Bi|ld.png]]';
    expect(previews(stateOf(text), context)).toEqual([`unter ${text.length - 1}`]);
  });

  it('lädt ein Bild aus einem Unterordner nach seinem Namen', async () => {
    const context = await contextOf();
    const view = editorWith('Text\n\n![[Kontrollfragen Übersicht.png]]', context);
    await vi.waitFor(() => expect(view.dom.querySelector('.cm-preview-embed img')).not.toBeNull());
    const img = view.dom.querySelector('.cm-preview-embed img');
    expect(img?.getAttribute('src')).toBe(`test://${IMAGE}`);
    expect(img?.closest('.internal-embed')?.classList.contains('image-embed')).toBe(true);
    view.destroy();
  });

  it('setzt bei Klick den Cursor ans Ende und lässt das Bild unter dem Quelltext stehen', async () => {
    const context = await contextOf();
    const doc = 'Text\n\n![[Kontrollfragen Übersicht.png]]';
    const view = editorWith(doc, context);
    await vi.waitFor(() => expect(view.dom.querySelector('.cm-preview-embed img')).not.toBeNull());
    view.dom
      .querySelector('.cm-preview-embed img')
      ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    expect(view.state.selection.main.head).toBe(doc.length);
    const lines = [...view.dom.querySelectorAll('.cm-line')].map((line) => line.textContent);
    expect(lines).toContain('![[Kontrollfragen Übersicht.png]]');
    await vi.waitFor(() => expect(view.dom.querySelector('.cm-preview-embed img')).not.toBeNull());
    view.destroy();
  });

  it('rendert neu, wenn das eingebettete Bild erst später in den Vault kommt', async () => {
    const context = await contextOf({ 'Notiz.md': '' });
    const view = editorWith('Text\n\n![[Neu.png]]', context);
    await vi.waitFor(() =>
      expect(view.dom.querySelector('.cm-preview-embed .mod-empty')).not.toBeNull(),
    );
    await context.vault.createBinary('Neu.png', new ArrayBuffer(0));
    refreshEmbedPreviews(view);
    await vi.waitFor(() => expect(view.dom.querySelector('.cm-preview-embed img')).not.toBeNull());
    view.destroy();
  });
});
