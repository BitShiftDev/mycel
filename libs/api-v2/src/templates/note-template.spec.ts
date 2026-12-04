// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { beforeAll, describe, expect, it } from 'vitest';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from '../editor/markdown-view';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry } from '../markdown/post-processors';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { insertTemplate, mergeTemplateProperties, prepareTemplate } from './note-template';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

const expand = (text: string) =>
  text.replaceAll('{{date}}', '2026-12-04').replaceAll('{{title}}', 'Plan: Mycel');

describe('prepareTemplate', () => {
  it('splits properties and body and expands both', () => {
    expect(
      prepareTemplate('---\ndatum: {{date}}\ntags: [tag]\n---\n# {{title}}\n', expand),
    ).toEqual({ properties: { datum: '2026-12-04', tags: ['tag'] }, body: '# Plan: Mycel\n' });
  });

  it('expands values after parsing when the expanded YAML is broken', () => {
    expect(prepareTemplate('---\ntitel: {{title}}\n---\nText', expand).properties).toEqual({
      titel: 'Plan: Mycel',
    });
    expect(prepareTemplate('---\ntitel: "{{title}}"\n---\nText', expand).properties).toEqual({
      titel: 'Plan: Mycel',
    });
    expect(prepareTemplate('---\ntitel: Neu {{title}}\n---\nText', expand).properties).toEqual({
      titel: 'Neu Plan: Mycel',
    });
  });

  it('has no properties without frontmatter', () => {
    expect(prepareTemplate('Nur {{title}}', expand)).toEqual({
      properties: null,
      body: 'Nur Plan: Mycel',
    });
  });
});

describe('mergeTemplateProperties', () => {
  it('adds missing keys, unites lists and keeps existing single values', () => {
    const target: Record<string, unknown> = { status: 'offen', tags: ['a'], leer: null };
    mergeTemplateProperties(target, {
      status: 'neu',
      tags: ['a', 'b'],
      leer: 'gefüllt',
      typ: 'Plan',
      aliases: 'x',
    });
    expect(target).toEqual({
      status: 'offen',
      tags: ['a', 'b'],
      leer: 'gefüllt',
      typ: 'Plan',
      aliases: 'x',
    });
  });
});

describe('insertTemplate', () => {
  async function open(text: string) {
    const vault = new Vault(new MemoryVaultAdapter({ 'Notiz.md': text }));
    await vault.load();
    const metadataCache = new MetadataCache(vault, {
      parser: { parse: async (source) => extractMetadata(source) },
    });
    const renderer = new MarkdownRenderService({
      vault,
      metadataCache,
      postProcessors: new PostProcessorRegistry(),
    });
    const views = new ViewRegistry();
    views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault, { renderer }));
    views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
    const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
    document.body.append(workspace.getLeaf().containerEl);
    const view = (await workspace.openFile('Notiz.md')).view;
    if (!(view instanceof MarkdownView)) throw new Error('Keine MarkdownView');
    return view;
  }

  it('merges properties and inserts the body at the cursor', async () => {
    const view = await open('---\ntags: [a]\n---\nAnfang\nEnde');
    const editor = view.editorView;
    editor.dispatch({ selection: { anchor: editor.state.doc.toString().indexOf('Ende') } });
    const ok = insertTemplate(view, { properties: { tags: ['b'], typ: 'Plan' }, body: 'Mitte\n' });
    expect(ok).toBe(true);
    expect(view.getViewData()).toBe(
      '---\ntags:\n  - a\n  - b\ntyp: Plan\n---\nAnfang\nMitte\nEnde',
    );
  });

  it('refuses the reading view', async () => {
    const view = await open('Text');
    await view.setMode('preview');
    expect(insertTemplate(view, { properties: null, body: 'x' })).toBe(false);
    expect(view.getViewData()).toBe('Text');
  });
});
