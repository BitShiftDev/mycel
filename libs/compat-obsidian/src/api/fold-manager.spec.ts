// @vitest-environment jsdom
import {
  FoldStore,
  MARKDOWN_VIEW_TYPE,
  MarkdownView as MarkdownRuntime,
  MemoryVaultAdapter,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MarkdownView } from '../workspace/markdown-view';
import { App } from './app';

beforeAll(() => {
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

const NOTE = '# Eins\nText\n# Zwei\nEnde';

async function setup(options: { folds?: boolean } = {}) {
  const adapter = new MemoryVaultAdapter({ 'Notiz.md': NOTE, 'Vorlage.md': NOTE });
  const model = new VaultModel(adapter);
  await model.load();
  const index = new MetadataIndex(model, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await index.initialize();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  const folds = new FoldStore({ vault: model });
  if (options.folds !== false) workbench.provideFolds(folds);
  workbench.views.register(
    MARKDOWN_VIEW_TYPE,
    (leaf) => new MarkdownRuntime(leaf, model, { folds }),
  );
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const runtime = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  document.body.append(runtime.getLeaf().containerEl);
  const app = new App(workbench, { vault: model, metadataCache: index, workspace: runtime });

  async function open(path: string): Promise<MarkdownView> {
    const leaf = app.workspace.getLeaf();
    await leaf.openFile(app.vault.getFileByPath(path)!);
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) throw new Error('Keine MarkdownView');
    return view;
  }

  return { app, folds, open };
}

describe('app.foldManager', () => {
  it('überträgt die Faltung einer Vorlage auf eine neue Notiz wie die täglichen Notizen', async () => {
    const { app, open } = await setup();
    const template = app.vault.getFileByPath('Vorlage.md')!;
    app.foldManager.save(template, { folds: [{ from: 0, to: 1 }], lines: 4 });
    // So liest die Bibliothek der täglichen Notizen: synchron, ohne `await`.
    const info = app.foldManager.load(template);
    const created = await app.vault.create('2026-12-21.md', NOTE);
    app.foldManager.save(created, info);
    const view = await open('2026-12-21.md');
    expect(view.currentMode.getFoldInfo()).toEqual({ folds: [{ from: 0, to: 1 }], lines: 4 });
  });

  it('liefert für eine Notiz ohne Faltung null und eine Kopie statt des gespeicherten Objekts', async () => {
    const { app, folds } = await setup();
    const file = app.vault.getFileByPath('Notiz.md')!;
    expect(app.foldManager.load(file)).toBeNull();
    app.foldManager.save(file, { folds: [{ from: 2, to: 3 }], lines: 4 });
    const loaded = app.foldManager.load(file)!;
    (loaded.folds as { from: number; to: number }[]).push({ from: 0, to: 1 });
    expect(folds.load('Notiz.md')?.folds).toHaveLength(1);
  });

  it('merkt sich die Faltung ohne Editor im Speicher', async () => {
    const { app } = await setup({ folds: false });
    const file = app.vault.getFileByPath('Notiz.md')!;
    app.foldManager.save(file, { folds: [{ from: 2, to: 3 }], lines: 4 });
    expect(app.foldManager.load(file)).toEqual({ folds: [{ from: 2, to: 3 }], lines: 4 });
  });
});

describe('MarkdownView: getFoldInfo und applyFoldInfo', () => {
  it('klappt in Editor und Leseansicht dieselben Abschnitte', async () => {
    const { open } = await setup();
    const view = await open('Notiz.md');
    expect(view.editMode.getFoldInfo()).toEqual({ folds: [], lines: 4 });
    view.currentMode.applyFoldInfo({ folds: [{ from: 2, to: 3 }], lines: 4 });
    expect(view.previewMode.getFoldInfo()?.folds).toEqual([{ from: 2, to: 3 }]);
    view.previewMode.applyFoldInfo({ folds: [], lines: 4 });
    expect(view.editMode.getFoldInfo()?.folds).toEqual([]);
  });
});
