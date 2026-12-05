// @vitest-environment jsdom
import { EditorView } from '@codemirror/view';
import { MemoryVaultAdapter, Workbench, Workspace as WorkspaceRuntime } from '@mycel/api-v2';
import { MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { Component } from '../api/component';
import type { EmbeddedMarkdownEditor } from './embedded-editor';
import { editorInfoField, type MarkdownFileInfo } from './editor-fields';
import type { MarkdownEmbed } from './markdown-embed';

afterEach(() => document.body.replaceChildren());

async function setup() {
  const adapter = new MemoryVaultAdapter({ 'Notiz.md': 'Text' });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  const workspace = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  return new App(workbench, { vault, metadataCache, workspace });
}

type EditorClass = new (
  app: App,
  containerEl: HTMLElement,
  owner: MarkdownFileInfo,
) => EmbeddedMarkdownEditor;

/** So holen sich Kanban und Thino die Basisklasse ihres Editors. */
function editorClassOf(app: App): EditorClass {
  const create = app.embedRegistry.embedByExtension['md'] as unknown as (
    context: unknown,
    file: null,
    subpath: string,
  ) => MarkdownEmbed;
  const embed = create({ app, containerEl: document.createElement('div') }, null, '');
  embed.load();
  embed.editable = true;
  embed.showEditor();
  const editorClass = Object.getPrototypeOf(Object.getPrototypeOf(embed.editMode))
    .constructor as EditorClass;
  embed.unload();
  return editorClass;
}

describe('Einbettung md', () => {
  it('gibt eine Editorklasse heraus, von der Plugins eigene ableiten', async () => {
    const app = await setup();
    const Base = editorClassOf(app);
    const changes = vi.fn();
    const keys: string[] = [];
    class CardEditor extends Base {
      override buildLocalExtensions() {
        const extensions = super.buildLocalExtensions();
        keys.push(this.owner.file?.path ?? 'ohne Datei');
        return extensions;
      }
      override onUpdate(update: never, changed: boolean) {
        super.onUpdate(update, changed);
        if (changed) changes(this.get());
      }
    }
    const containerEl = document.body.appendChild(document.createElement('div'));
    const owner: MarkdownFileInfo = { app, file: null };
    const parent = new Component();
    parent.load();
    const editor = parent.addChild(new CardEditor(app, containerEl, owner));

    editor.set('Hallo');
    editor.editor.replaceRange('!', { line: 0, ch: 5 });

    expect(keys).toEqual(['ohne Datei']);
    expect(editor.cm).toBeInstanceOf(EditorView);
    expect(editor.cm.state.field(editorInfoField)).toBe(owner);
    expect(changes).toHaveBeenLastCalledWith('Hallo!');
    expect(containerEl.querySelector('.cm-editor')).not.toBeNull();

    parent.removeChild(editor);
    expect(containerEl.children).toHaveLength(0);
  });

  it('lädt die Datei in die gerenderte Einbettung', async () => {
    const app = await setup();
    const containerEl = document.createElement('div');
    const create = app.embedRegistry.getEmbedCreator(app.vault.getFileByPath('Notiz.md')!);
    const embed = (create as unknown as (...args: unknown[]) => MarkdownEmbed)(
      { app, containerEl },
      app.vault.getFileByPath('Notiz.md'),
      '',
    );
    embed.editable = true;
    embed.showEditor();
    await embed.loadFile();
    expect(embed.text).toBe('Text');
  });

  it('merkt sich einen eingesetzten activeEditor, bis er wieder null ist', async () => {
    const app = await setup();
    const owner: MarkdownFileInfo = { app, file: null };
    app.workspace.activeEditor = owner;
    expect(app.workspace.activeEditor).toBe(owner);
    app.workspace.activeEditor = null;
    expect(app.workspace.activeEditor).toBeNull();
  });
});
