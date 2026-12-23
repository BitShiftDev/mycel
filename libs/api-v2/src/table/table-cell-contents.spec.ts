// @vitest-environment jsdom
import { forceParsing } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { MemoryVaultAdapter, MetadataCache, Vault, type VaultFile } from '@mycel/core';
import { extractMetadata, mycelMarkdownLanguage } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshEmbedPreviews } from '../editor/embed-preview';
import type { ExternalLibraries } from '../libraries/external-libraries';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry } from '../markdown/post-processors';
import type { CellContext } from './table-cell-contents';
import { tableEditor } from './table-editor';

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  document.body.replaceChildren();
});

function open(rows: readonly string[], content?: CellContext): EditorView {
  const doc = ['Text', '', '| Kopf | Rest |', '| --- | --- |', ...rows].join('\n');
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      extensions: [mycelMarkdownLanguage(), tableEditor(undefined, content)],
    }),
  });
  forceParsing(view, view.state.doc.length, 1000);
  view.dispatch({});
  views.push(view);
  return view;
}

const cells = (view: EditorView) => [
  ...view.dom.querySelectorAll<HTMLElement>('td .table-cell-display'),
];

async function vaultContent() {
  const vault = new Vault(new MemoryVaultAdapter({ 'Notiz.md': '', 'Bild.png': '' }));
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const released: string[] = [];
  const fillMath = vi.fn(async (el: HTMLElement, source: string, display: boolean) => {
    el.classList.add('is-loaded');
    el.textContent = `${display ? 'Block' : 'Zeile'}: ${source}`;
  });
  const renderer = new MarkdownRenderService({
    vault,
    metadataCache,
    postProcessors: new PostProcessorRegistry(),
    libraries: { fillMath } as unknown as ExternalLibraries,
    resourceUrl: async (file: VaultFile) => ({
      url: `test://${file.path}`,
      release: () => released.push(file.path),
    }),
  });
  return { vault, released, content: { renderer, sourcePath: () => 'Notiz.md' } };
}

describe('Formeln und Einbettungen in Tabellenzellen', () => {
  it('setzt Formeln wie die Leseansicht, auch mit doppeltem Dollar', async () => {
    const { content } = await vaultContent();
    const view = open(['| $a \\cdot b$ | $$c$$ |'], content);
    await vi.waitFor(() =>
      expect(cells(view).map((cell) => cell.textContent)).toEqual([
        'Zeile: a \\cdot b',
        'Block: c',
      ]),
    );
  });

  it('hält eine lange Formel nicht für ein überlanges Wort', async () => {
    const { content } = await vaultContent();
    const formula = '$' + 'x+'.repeat(40) + 'y$';
    const view = open([`| ${formula} | ${'x'.repeat(50)} |`], content);
    expect(cells(view).map((cell) => cell.classList.contains('mod-long-word'))).toEqual([
      false,
      true,
    ]);
  });

  it('zeigt Bilder und gibt sie mit der Tabelle wieder frei', async () => {
    const { content, released } = await vaultContent();
    const view = open(['| ![[Bild.png\\|80]] | Text |'], content);
    await vi.waitFor(() => {
      const image = view.dom.querySelector('td img');
      expect(image?.getAttribute('src')).toBe('test://Bild.png');
      expect(image?.getAttribute('width')).toBe('80');
    });
    expect(released).toEqual([]);
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(released).toEqual(['Bild.png']);
  });

  it('holt ein Bild nach, das erst später in den Vault kommt', async () => {
    const { content, vault } = await vaultContent();
    const view = open(['| ![[Neu.png]] | ![[Bild.png]] |'], content);
    await vi.waitFor(() => {
      expect(view.dom.querySelectorAll('td .mod-empty')).toHaveLength(1);
      expect(view.dom.querySelectorAll('td img')).toHaveLength(1);
    });
    const before = view.dom.querySelector('td img');
    await vault.createBinary('Neu.png', new ArrayBuffer(0));
    refreshEmbedPreviews(view);
    await vi.waitFor(() => expect(view.dom.querySelectorAll('td img')).toHaveLength(2));
    expect(view.dom.contains(before)).toBe(true);
  });

  it('nennt ohne Renderer wenigstens den Namen der Datei', () => {
    const view = open(['| ![[Bild.png]] | Text |']);
    expect(cells(view)[0]?.textContent).toBe('Bild.png');
  });
});
