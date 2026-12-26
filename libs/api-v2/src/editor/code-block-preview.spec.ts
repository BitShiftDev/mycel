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
  buildCodeBlockPreviews,
  codeBlockPreview,
  type CodeBlockPreviewContext,
} from './code-block-preview';

async function contextOf(): Promise<
  CodeBlockPreviewContext & { postProcessors: PostProcessorRegistry }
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
  const doc = textWithCursor.slice(0, cursor) + textWithCursor.slice(cursor + 1);
  const state = EditorState.create({
    doc,
    selection: EditorSelection.cursor(cursor),
    extensions: mycelMarkdownLanguage(),
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state;
}

/** Ersetzte Bereiche als Text. */
function replaced(state: EditorState, context: CodeBlockPreviewContext): string[] {
  const result: string[] = [];
  buildCodeBlockPreviews(state, context).between(0, state.doc.length, (from, to) => {
    result.push(state.sliceDoc(from, to));
  });
  return result;
}

afterEach(() => document.body.replaceChildren());

const QUERY = '```tasks\nnot done\n```';

/** Editor mit einer Abfrage ab Zeile 2, der Cursor steht davor. */
function open(context: CodeBlockPreviewContext, doc = `Text\n\n${QUERY}`): EditorView {
  return new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      extensions: [mycelMarkdownLanguage(), codeBlockPreview(context)],
    }),
  });
}

describe('Codeblöcke von Plugins in der Live Preview', () => {
  it('ersetzt nur abgeschlossene Blöcke mit Handler, die die Auswahl nicht berührt', async () => {
    const context = await contextOf();
    context.postProcessors.registerCodeBlock('tasks', () => undefined);
    expect(replaced(stateOf(`|Text\n\n${QUERY}\n\n\`\`\`js\nx\n\`\`\``), context)).toEqual([QUERY]);
    expect(replaced(stateOf(QUERY.replace('not', 'n|ot')), context)).toEqual([]);
    expect(replaced(stateOf('|Text\n\n```tasks\nnot done'), context)).toEqual([]);
    expect(replaced(stateOf('|Text\n\n- ```tasks\n  not done\n  ```'), context)).toEqual([]);
  });

  it('nennt dem Plugin die Zeilen des Blocks in der ganzen Notiz, auch nach Änderungen', async () => {
    const context = await contextOf();
    const infos: unknown[] = [];
    let element: HTMLElement | null = null;
    let sectionInfo: (() => unknown) | null = null;
    context.postProcessors.registerCodeBlock('tasks', (source, el, ctx) => {
      el.textContent = `Ergebnis für ${source}`;
      element = el;
      sectionInfo = () => ctx.getSectionInfo(el);
    });
    const view = open(context);
    await vi.waitFor(() => expect(element?.textContent).toBe('Ergebnis für not done'));
    infos.push(sectionInfo!());
    view.dispatch({ changes: { from: 0, insert: 'Neu\n' } });
    infos.push(sectionInfo!());
    expect(infos).toEqual([
      { text: `Text\n\n${QUERY}`, lineStart: 2, lineEnd: 4 },
      { text: `Neu\nText\n\n${QUERY}`, lineStart: 3, lineEnd: 5 },
    ]);
    view.destroy();
  });

  it('öffnet den Quelltext über den Knopf an der Ecke', async () => {
    const context = await contextOf();
    context.postProcessors.registerCodeBlock('tasks', () => undefined);
    const view = open(context);
    view.dom.querySelector<HTMLElement>('.edit-block-button')!.click();
    expect(view.state.doc.lineAt(view.state.selection.main.head).text).toBe('not done');
    expect(view.dom.querySelector('.cm-preview-code-block')).toBeNull();
    view.destroy();
  });

  it('folgt dem An- und Abmelden von Sprachen', async () => {
    const context = await contextOf();
    const view = open(context);
    expect(view.dom.querySelector('.cm-preview-code-block')).toBeNull();
    const registration = context.postProcessors.registerCodeBlock('tasks', () => undefined);
    await vi.waitFor(() => expect(view.dom.querySelector('.cm-preview-code-block')).not.toBeNull());
    registration.dispose();
    await vi.waitFor(() => expect(view.dom.querySelector('.cm-preview-code-block')).toBeNull());
    view.destroy();
  });
});
