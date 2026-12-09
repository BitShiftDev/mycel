// @vitest-environment jsdom
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { MemoryVaultAdapter, MetadataCache, Vault } from '@mycel/core';
import { extractMetadata, mycelMarkdownLanguage } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry } from '../markdown/post-processors';
import {
  buildCalloutPreviews,
  calloutPreview,
  type CalloutPreviewContext,
} from './callout-preview';

async function contextOf(): Promise<
  CalloutPreviewContext & { postProcessors: PostProcessorRegistry }
> {
  const vault = new Vault(new MemoryVaultAdapter({ 'Notiz.md': '' }));
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const postProcessors = new PostProcessorRegistry();
  const renderer = new MarkdownRenderService({ vault, metadataCache, postProcessors });
  return {
    renderer,
    sourcePath: () => 'Notiz.md',
    hoverParent: { hoverPopover: null },
    postProcessors,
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

/** Ersetzte Bereiche als Text. */
function replaced(state: EditorState, context: CalloutPreviewContext): string[] {
  const result: string[] = [];
  buildCalloutPreviews(state, context).between(0, state.doc.length, (from, to) => {
    result.push(state.sliceDoc(from, to));
  });
  return result;
}

afterEach(() => document.body.replaceChildren());

describe('Callouts in der Live Preview', () => {
  it('ersetzt oberste Callouts, solange die Auswahl sie nicht berührt', async () => {
    const context = await contextOf();
    const text = '|Text\n\n> [!tip] Titel\n> Inhalt\n\n> Zitat\n\n- > [!note] in Liste';
    expect(replaced(stateOf(text), context)).toEqual(['> [!tip] Titel\n> Inhalt']);
    expect(replaced(stateOf('> [!tip] Ti|tel\n> Inhalt'), context)).toEqual([]);
    expect(replaced(stateOf('> [!tip] Titel\n> Inhalt|'), context)).toEqual([]);
    // Faltzeichen und Metadaten gehören zur Kopfzeile.
    expect(replaced(stateOf('|\n\n> [!faq|wide]- Frage\n> Antwort'), context)).toEqual([
      '> [!faq|wide]- Frage\n> Antwort',
    ]);
  });

  it('rendert das Callout wie die Leseansicht und entlädt Kinder mit ihm', async () => {
    const context = await contextOf();
    const unloaded: string[] = [];
    context.postProcessors.register((el, ctx) => {
      if (el.querySelector('.callout')) {
        ctx.addChild({ load() {}, unload: () => unloaded.push('callout') });
      }
    });
    const parent = document.createElement('div');
    document.body.append(parent);
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: 'Text\n\n> [!warning] Achtung\n> Inhalt',
        extensions: [mycelMarkdownLanguage(), calloutPreview(context)],
      }),
    });
    await vi.waitFor(() =>
      expect(view.dom.querySelector('.cm-callout .callout-title-inner')).not.toBeNull(),
    );
    const callout = view.dom.querySelector<HTMLElement>('.cm-callout .callout');
    expect(callout?.dataset['callout']).toBe('warning');
    expect(callout?.querySelector('.callout-title-inner')?.textContent).toBe('Achtung');
    expect(callout?.querySelector('.callout-content')?.textContent?.trim()).toBe('Inhalt');

    // Cursor hinein: Der Quelltext kommt zurück, das Callout wird entladen.
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(view.dom.querySelector('.cm-callout')).toBeNull();
    expect(unloaded).toEqual(['callout']);
    view.destroy();
  });

  it('setzt den Cursor bei einem Klick ins Callout und zeigt den Quelltext', async () => {
    const context = await contextOf();
    const parent = document.createElement('div');
    document.body.append(parent);
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: 'Text\n\n> [!note] Titel\n> Inhalt',
        extensions: [mycelMarkdownLanguage(), calloutPreview(context)],
      }),
    });
    await vi.waitFor(() =>
      expect(view.dom.querySelector('.cm-callout .callout-content')).not.toBeNull(),
    );
    const content = view.dom.querySelector('.cm-callout .callout-content');
    content?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    expect(view.state.selection.main.head).toBe('Text\n\n> [!note] Titel'.length);
    expect(view.dom.querySelector('.cm-callout')).toBeNull();
    view.destroy();
  });
});
