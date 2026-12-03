// @vitest-environment jsdom
import {
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  WorkspaceLayout,
} from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry } from '../markdown/post-processors';
import { FILE_PROPERTIES_VIEW_TYPE, FilePropertiesView } from '../properties/file-properties-view';
import { Properties } from '../properties/properties';
import { BaseView } from '../views/view';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from './markdown-view';

const SAVE_DELAY = 50;

/** Zeigt eine Datei ohne Editor, wie es Views von Plugins tun. */
class FileStateView extends BaseView {
  private file = '';

  getViewType(): string {
    return 'andere-ansicht';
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
}

beforeAll(() => {
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const config = new VaultConfig(adapter);
  await config.load();
  const properties = new Properties({ config, metadataCache });
  const renderer = new MarkdownRenderService({
    vault,
    metadataCache,
    postProcessors: new PostProcessorRegistry(),
  });
  const views = new ViewRegistry();
  views.register(
    MARKDOWN_VIEW_TYPE,
    (leaf) => new MarkdownView(leaf, vault, { saveDelay: SAVE_DELAY, renderer, properties }),
  );
  views.register(
    FILE_PROPERTIES_VIEW_TYPE,
    (leaf) => new FilePropertiesView(leaf, { vault, metadataCache, properties }),
  );
  views.register('andere-ansicht', (leaf) => new FileStateView(leaf));
  views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);

  async function open(path: string): Promise<MarkdownView> {
    const view = (await workspace.openFile(path)).view;
    if (!(view instanceof MarkdownView)) throw new Error('Keine MarkdownView');
    return view;
  }
  async function fileProperties(): Promise<FilePropertiesView> {
    const leaf = await workspace.ensureDockLeaf('right', FILE_PROPERTIES_VIEW_TYPE);
    const view = leaf.view;
    if (!(view instanceof FilePropertiesView)) throw new Error('Keine FilePropertiesView');
    document.body.append(leaf.containerEl);
    return view;
  }

  return { adapter, config, vault, metadataCache, workspace, open, fileProperties };
}

function sourceProperties(view: MarkdownView): HTMLElement | null {
  return view.editorView.contentDOM.querySelector('.metadata-container');
}

describe('MarkdownView mit Eigenschaften', () => {
  it('ersetzt die Frontmatter im Editor durch den Eigenschaften-Editor', async () => {
    const { open } = await setup({ 'Notiz.md': '---\nstatus: offen\n---\nText' });
    const view = await open('Notiz.md');

    const container = sourceProperties(view);
    expect(container?.querySelector<HTMLElement>('.metadata-property')?.dataset['propertyKey']).toBe('status');
    expect(view.editorView.contentDOM.textContent).not.toContain('status: offen');
    expect(view.editorView.contentDOM.textContent).toContain('Text');
  });

  it('schreibt Änderungen in den Text und speichert wie eine Eingabe', async () => {
    vi.useFakeTimers();
    const { adapter, open } = await setup({ 'Notiz.md': '---\nstatus: offen\n---\nText' });
    const view = await open('Notiz.md');
    const input = sourceProperties(view)!.querySelector<HTMLInputElement>(
      '.metadata-property-value input',
    )!;

    input.value = 'erledigt';
    input.dispatchEvent(new Event('change'));
    expect(view.getViewData()).toBe('---\nstatus: erledigt\n---\nText');
    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
    expect(await adapter.read('Notiz.md')).toBe('---\nstatus: erledigt\n---\nText');
  });

  it('legt für „Eigenschaft hinzufügen“ einen leeren Block an', async () => {
    const { open } = await setup({ 'Notiz.md': 'Text' });
    const view = await open('Notiz.md');
    expect(sourceProperties(view)).toBeNull();

    expect(view.addProperty()).toBe(true);
    expect(view.getViewData()).toBe('---\n---\nText');
    const key = sourceProperties(view)?.querySelector('.is-pending .metadata-property-key-input');
    expect(document.activeElement).toBe(key);
  });

  it('zeigt die Eigenschaften in der Leseansicht statt des YAML', async () => {
    const { open } = await setup({ 'Notiz.md': '---\nstatus: offen\n---\nText' });
    const view = await open('Notiz.md');
    await view.setMode('preview');

    const preview = view.preview!;
    const header = preview.headerEl.querySelector<HTMLElement>('.metadata-container');
    expect(header?.hidden).toBe(false);
    expect(header?.querySelector<HTMLElement>('.metadata-property')?.dataset['propertyKey']).toBe('status');
    expect(preview.containerEl.classList.contains('mycel-hide-frontmatter')).toBe(true);
  });

  it('lässt ungültiges YAML und die Darstellung „source“ als Text stehen', async () => {
    const broken = await setup({ 'Kaputt.md': '---\n: [\n---\nText' });
    expect(sourceProperties(await broken.open('Kaputt.md'))).toBeNull();
    document.body.replaceChildren();

    const source = await setup({
      'Notiz.md': '---\nstatus: offen\n---\nText',
      '.obsidian/app.json': JSON.stringify({ propertiesInDocument: 'source' }),
    });
    const view = await source.open('Notiz.md');
    expect(sourceProperties(view)).toBeNull();
    expect(view.editorView.contentDOM.textContent).toContain('status: offen');
    expect(view.addProperty()).toBe(false);
  });

  it('zeigt die Eigenschaften der aktiven Notiz in der Seitenleiste und schreibt über den Editor', async () => {
    const { adapter, open, fileProperties } = await setup({
      'Notiz.md': '---\nstatus: offen\n---\nText',
    });
    const editorView = await open('Notiz.md');
    const pane = await fileProperties();
    expect(pane.currentFile?.path).toBe('Notiz.md');

    const input = pane.contentEl.querySelector<HTMLInputElement>('.metadata-property-value input')!;
    input.value = 'erledigt';
    input.dispatchEvent(new Event('change'));
    expect(editorView.getViewData()).toBe('---\nstatus: erledigt\n---\nText');
    await vi.waitFor(async () =>
      expect(await adapter.read('Notiz.md')).toBe('---\nstatus: erledigt\n---\nText'),
    );
  });

  it('schreibt ohne offenen Editor direkt in die Datei', async () => {
    const { adapter, workspace, fileProperties } = await setup({ 'Notiz.md': 'Text' });
    // Ein Tab zeigt die Notiz, aber nicht im Markdown-Editor.
    await workspace.getLeaf().setViewState({ type: 'andere-ansicht', state: { file: 'Notiz.md' } });
    const pane = await fileProperties();
    expect(pane.currentFile?.path).toBe('Notiz.md');

    pane.addProperty();
    const key = pane.contentEl.querySelector<HTMLInputElement>('.metadata-property-key-input')!;
    key.value = 'status';
    key.dispatchEvent(new Event('change'));
    await vi.waitFor(async () =>
      expect(await adapter.read('Notiz.md')).toBe('---\nstatus:\n---\nText'),
    );
  });
});
