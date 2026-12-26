// @vitest-environment jsdom
import { StateField } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import {
  MARKDOWN_VIEW_TYPE,
  MarkdownRenderService,
  MarkdownView as MarkdownRuntime,
  MemoryVaultAdapter,
  PropertiesEditor,
  Properties,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import {
  MetadataCache as MetadataIndex,
  Vault as VaultModel,
  VaultConfig,
  type VaultFile,
  WorkspaceLayout,
} from '@mycel/core';
import { extractMetadata, getFrontMatterInfo, parseYaml } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { Component } from '../api/component';
import { Plugin } from '../api/plugin';
import { CodeMirrorEditor } from '../editor/codemirror-editor';
import { Editor } from '../editor/editor';
import {
  editorEditorField,
  editorInfoField,
  editorLivePreviewField,
  editorViewField,
  type MarkdownFileInfo,
} from '../editor/editor-fields';
import { Menu } from '../ui/menu';
import { entryOf } from '../vault/files';
import { MarkdownPreviewView, MarkdownView } from './markdown-view';
import { TextFileView } from './text-file-view';
import { FileView } from './view';
import { WorkspaceLeaf } from './workspace-leaf';

const SAVE_DELAY = 20;

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

class TestPlugin extends Plugin {}

const MANIFEST = {
  id: 'test',
  name: 'Test',
  author: '',
  version: '1.0.0',
  minAppVersion: '1.0.0',
  description: '',
};

async function setup() {
  document.body.innerHTML = '<div class="workspace"></div>';
  const adapter = new MemoryVaultAdapter({ 'Notiz.md': 'Hallo Welt', 'Zwei.md': '# Zwei' });
  const model = new VaultModel(adapter, { name: 'Test' });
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
  const renderer = new MarkdownRenderService({
    vault: model,
    metadataCache: index,
    postProcessors: workbench.postProcessors,
  });
  // Wie das interne Plugin des Editors in libs/ui.
  workbench.views.register(
    MARKDOWN_VIEW_TYPE,
    (leaf) =>
      new MarkdownRuntime(leaf, model, {
        renderer,
        extensions: workbench.editorExtensions,
        contextMenu: workbench.editorContextMenu,
        saveDelay: SAVE_DELAY,
      }),
  );
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const runtime = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  document.querySelector('.workspace')?.append(runtime.getLeaf().containerEl);
  const app = new App(workbench, { vault: model, metadataCache: index, workspace: runtime });
  const plugin = new TestPlugin(app, MANIFEST);
  plugin.load();

  async function open(path = 'Notiz.md'): Promise<{ leaf: WorkspaceLeaf; view: MarkdownView }> {
    const leaf = app.workspace.getLeaf();
    await leaf.openFile(app.vault.getFileByPath(path)!);
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) throw new Error('Keine MarkdownView');
    return { leaf, view };
  }

  return { adapter, app, plugin, workbench, index, open };
}

describe('MarkdownView', () => {
  it('zeigt Plugins unter metadataEditor die Zeilen des Eigenschaften-Editors', async () => {
    const { adapter, index, open } = await setup();
    const { view } = await open();
    expect(view.metadataEditor.rendered).toEqual([]);
    // Plugins hängen den Knopf ungeprüft um; ohne Eigenschaften ist er lose.
    const detached = view.metadataEditor.addPropertyButtonEl;
    expect(detached.isConnected).toBe(false);
    expect(view.metadataEditor.addPropertyButtonEl).toBe(detached);

    const config = new VaultConfig(adapter);
    await config.load();
    const editor = new PropertiesEditor({
      document,
      properties: new Properties({ config, metadataCache: index }),
      onChange: () => undefined,
    });
    editor.setProperties({ status: 'offen' });
    view.contentEl.querySelector('.markdown-source-view')!.prepend(editor.containerEl);

    const [row] = view.metadataEditor.rendered;
    expect(row?.entry.key).toBe('status');
    expect(row?.containerEl.classList.contains('metadata-property')).toBe(true);
    expect(view.metadataEditor.rendered[0]).toBe(row);
    expect(view.metadataEditor.contentEl.classList.contains('metadata-content')).toBe(true);
    expect(view.metadataEditor.addPropertyButtonEl).not.toBe(detached);
  });

  it('führt Eigenschaften aus metadataEditor.insertProperties in die Notiz ein', async () => {
    const { adapter, open } = await setup();
    await adapter.write('Drei.md', '---\ntags: [a]\nstand: alt\nleer: x\n---\nText');
    const { view } = await open('Notiz.md');

    view.metadataEditor.insertProperties({ modul: '[[Modul A]]' });
    expect(view.getViewData()).toContain('modul: "[[Modul A]]"');
    expect(view.getViewData().endsWith('Hallo Welt')).toBe(true);

    view.setViewData(await adapter.read('Drei.md'), true);
    view.metadataEditor.insertProperties({ tags: ['a', 'b'], stand: 'neu', leer: null });
    const frontmatter = parseYaml(getFrontMatterInfo(view.getViewData()).frontmatter);
    expect(frontmatter).toEqual({ tags: ['a', 'b'], stand: 'neu', leer: 'x' });
  });

  it('is what plugins find for notes: leaf.view, getActiveViewOfType and activeEditor', async () => {
    const { app, open } = await setup();
    const { leaf, view } = await open();

    expect(view).toBeInstanceOf(TextFileView);
    expect(view).toBeInstanceOf(FileView);
    expect(leaf.view).toBe(view);
    expect(app.workspace.getActiveViewOfType(MarkdownView)).toBe(view);
    expect(app.workspace.activeEditor).toBe(view);
    expect(app.workspace.getLeavesOfType('markdown')).toEqual([leaf]);

    expect(view.getViewType()).toBe('markdown');
    expect(view.file).toBe(app.vault.getFileByPath('Notiz.md'));
    expect(view.getDisplayText()).toBe('Notiz');
    expect(view.data).toBe('Hallo Welt');
    expect(view.getViewData()).toBe('Hallo Welt');
    expect(view.getState()).toEqual({ file: 'Notiz.md', mode: 'source' });
    expect(view.containerEl.querySelector('.markdown-source-view .cm-editor')).not.toBeNull();
    expect(view.contentEl.classList.contains('view-content')).toBe(true);
  });

  it('follows the file when the tab opens another note', async () => {
    const { app, open } = await setup();
    const { leaf, view } = await open();
    await leaf.openFile(app.vault.getFileByPath('Zwei.md')!);
    expect(leaf.view).toBe(view);
    expect(view.file?.path).toBe('Zwei.md');
    expect(view.editor.getValue()).toBe('# Zwei');
  });

  it('edits through the editor, saves and fires editor-change', async () => {
    vi.useFakeTimers();
    const { adapter, app, open } = await setup();
    const { view } = await open();
    const changes: [Editor, MarkdownFileInfo][] = [];
    app.workspace.on('editor-change', (...args: unknown[]) => {
      changes.push(args as [Editor, MarkdownFileInfo]);
    });

    expect(view.editor).toBeInstanceOf(CodeMirrorEditor);
    view.editor.replaceRange('schöne ', { line: 0, ch: 6 });
    expect(view.data).toBe('Hallo schöne Welt');
    expect(changes).toEqual([[view.editor, view]]);

    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
    expect(await adapter.read('Notiz.md')).toBe('Hallo schöne Welt');

    view.setViewData('Ersetzt', false);
    await view.save();
    expect(await adapter.read('Notiz.md')).toBe('Ersetzt');
  });

  it('fires editor-paste and editor-drop before the editor handles them', async () => {
    const { app, open } = await setup();
    const { view } = await open();
    const cm = (view.editor as CodeMirrorEditor).cm;
    const seen: [string, Event, Editor, MarkdownFileInfo][] = [];
    app.workspace.on('editor-paste', (...args: unknown[]) => {
      const [evt, editor, info] = args as [ClipboardEvent, Editor, MarkdownFileInfo];
      seen.push(['paste', evt, editor, info]);
      evt.preventDefault();
      editor.replaceSelection('vom Plugin');
    });
    app.workspace.on('editor-drop', (...args: unknown[]) => {
      const [evt, editor, info] = args as [DragEvent, Editor, MarkdownFileInfo];
      seen.push(['drop', evt, editor, info]);
    });

    const paste = new Event('paste', { bubbles: true, cancelable: true });
    cm.contentDOM.dispatchEvent(paste);
    expect(seen.map(([name]) => name)).toEqual(['paste']);
    expect(seen[0]?.[1]).toBe(paste);
    expect(seen[0]?.[2]).toBe(view.editor);
    expect(seen[0]?.[3]).toBe(view);
    expect(view.editor.getValue()).toBe('vom PluginHallo Welt');

    // Ohne `preventDefault` bleibt das Ereignis dem Editor.
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    cm.contentDOM.dispatchEvent(drop);
    expect(seen.map(([name]) => name)).toEqual(['paste', 'drop']);
  });

  it('puts the editor state fields into every editor', async () => {
    const { open } = await setup();
    const { view } = await open();
    const cm = (view.editor as CodeMirrorEditor).cm;

    expect(cm.state.field(editorInfoField)).toBe(view);
    expect(cm.state.field(editorViewField)).toBe(view);
    expect(cm.state.field(editorEditorField)).toBe(cm);
    expect(cm.state.field(editorLivePreviewField)).toBe(true);
  });

  it('runs registered editor extensions until the plugin unloads', async () => {
    const { plugin, open } = await setup();
    const { view } = await open();
    const seen: (MarkdownFileInfo | undefined)[] = [];
    const extension = ViewPlugin.define((cm: EditorView) => {
      seen.push(cm.state.field(editorInfoField, false));
      return {};
    });
    const counter = StateField.define<number>({
      create: () => 0,
      update: (value, tr) => (tr.docChanged ? value + 1 : value),
    });

    plugin.registerEditorExtension([extension, counter]);
    const cm = (view.editor as CodeMirrorEditor).cm;
    expect(seen).toEqual([view]);
    view.editor.replaceSelection('!');
    expect(cm.state.field(counter, false)).toBe(1);

    plugin.unload();
    expect(cm.state.field(counter, false)).toBeUndefined();
  });

  it('applies changed extension arrays after workspace.updateOptions()', async () => {
    const { app, plugin, open } = await setup();
    const { view } = await open();
    const cm = (view.editor as CodeMirrorEditor).cm;
    const extensions: StateField<string>[] = [];
    plugin.registerEditorExtension(extensions);

    const late = StateField.define<string>({ create: () => 'da', update: (value) => value });
    extensions.push(late);
    expect(cm.state.field(late, false)).toBeUndefined();
    app.workspace.updateOptions();
    expect(cm.state.field(late, false)).toBe('da');
  });

  it('switches to the reading view through setState and keeps the editor as the source', async () => {
    const { app, open } = await setup();
    const { leaf, view } = await open();
    expect(view.currentMode).not.toBe(view.previewMode);

    await leaf.setViewState({ type: 'markdown', state: { file: 'Notiz.md', mode: 'preview' } });
    expect(view.getMode()).toBe('preview');
    expect(view.currentMode).toBe(view.previewMode);
    expect(view.previewMode).toBeInstanceOf(MarkdownPreviewView);
    expect(view.previewMode.containerEl.classList.contains('markdown-reading-view')).toBe(true);
    expect(view.previewMode.get()).toBe('Hallo Welt');
    expect(view.previewMode.file).toBe(view.file);
    // Auch in der Leseansicht bleibt die Notiz die aktive.
    expect(app.workspace.activeEditor).toBe(view);

    await view.setState({ mode: 'source' }, { history: false });
    expect(view.getMode()).toBe('source');
  });

  it('adds header actions next to the reading-view toggle', async () => {
    const { open } = await setup();
    const { view } = await open();
    const callback = vi.fn();
    const button = view.addAction('star', 'Merken', callback);
    expect(button.closest('.view-actions')).not.toBeNull();
    expect(button.getAttribute('aria-label')).toBe('Merken');
    button.click();
    expect(callback).toHaveBeenCalledOnce();
  });

  it('unloads children added by plugins when the tab closes', async () => {
    const { open } = await setup();
    const { leaf, view } = await open();
    const child = new Component();
    const unloaded = vi.fn();
    child.register(unloaded);
    view.addChild(child);

    leaf.detach();
    await vi.waitFor(() => expect(unloaded).toHaveBeenCalledOnce());
  });

  it('edits text without a file when a plugin derives its own view', async () => {
    const { app } = await setup();
    const saved = vi.fn();
    class Fragment extends MarkdownView {
      constructor(leaf: WorkspaceLeaf) {
        super(leaf);
        this.allowNoFile = true;
        this.file = null;
        this.data = '';
      }
      override async save(): Promise<void> {
        saved(this.getViewData());
        await super.save();
      }
    }
    const leaf = new WorkspaceLeaf(app);
    const view = new Fragment(leaf);
    await leaf.open(view);
    expect(leaf.view).toBe(view);
    document.body.append(leaf.containerEl);
    expect(leaf.containerEl.contains(view.containerEl)).toBe(true);

    const changed = vi.fn();
    app.workspace.on('editor-change', changed);
    view.setViewData('# Bild', true);
    await vi.waitFor(() => expect(view.editor.getValue()).toBe('# Bild'));
    const { cm } = view.editor as CodeMirrorEditor;
    expect(cm.state.facet(EditorView.editable)).toBe(true);
    expect(cm.state.field(editorInfoField)).toBe(view);
    await new Promise((resolve) => setTimeout(resolve, 3 * SAVE_DELAY));
    // Eingesetzter Text ist der gespeicherte; erst eine Eingabe speichert.
    expect(saved).not.toHaveBeenCalled();

    changed.mockClear();
    view.editor.replaceRange('!', { line: 0, ch: 6 });
    expect(changed).toHaveBeenCalledWith(view.editor, view);
    await vi.waitFor(() => expect(saved).toHaveBeenCalledWith('# Bild!'));

    saved.mockClear();
    view.editor.setValue('Zuletzt');
    leaf.detach();
    await vi.waitFor(() => expect(saved).toHaveBeenCalledWith('Zuletzt'));
    await vi.waitFor(() => expect(view._loaded).toBe(false));
  });
});

describe('editor commands', () => {
  it('run with the active editor and are disabled without one', async () => {
    const { app, plugin, workbench, open } = await setup();
    const calls: [Editor, unknown][] = [];
    plugin.addCommand({
      id: 'mark',
      name: 'Markieren',
      editorCallback: (editor, ctx) => {
        calls.push([editor, ctx]);
        editor.replaceSelection('**');
      },
    });
    const command = () => workbench.commands.get('test:mark');

    expect(command()?.isEnabled?.()).toBe(false);
    expect(workbench.commands.execute('test:mark')).toBe(false);

    const { leaf, view } = await open();
    expect(command()?.isEnabled?.()).toBe(true);
    expect(workbench.commands.execute('test:mark')).toBe(true);
    expect(calls).toEqual([[view.editor, view]]);
    expect(view.getViewData()).toBe('**Hallo Welt');
    expect(app.commands.findCommand('test:mark')?.editorCallback).toBeTypeOf('function');

    // In der Leseansicht gibt es nichts zu bearbeiten.
    await leaf.setViewState({ type: 'markdown', state: { file: 'Notiz.md', mode: 'preview' } });
    expect(command()?.isEnabled?.()).toBe(false);
  });

  it('prefer editorCheckCallback over the other callbacks', async () => {
    const { plugin, workbench, open } = await setup();
    const check = vi.fn((checking: boolean, editor: Editor) => {
      if (!checking) editor.setValue('geprüft');
      return editor.getValue().startsWith('Hallo');
    });
    const other = vi.fn();
    plugin.addCommand({
      id: 'check',
      name: 'Prüfen',
      editorCheckCallback: check,
      editorCallback: other,
      callback: other,
    });
    const { view } = await open();

    expect(workbench.commands.get('test:check')?.isEnabled?.()).toBe(true);
    expect(workbench.commands.execute('test:check')).toBe(true);
    expect(view.getViewData()).toBe('geprüft');
    expect(workbench.commands.get('test:check')?.isEnabled?.()).toBe(false);
    expect(other).not.toHaveBeenCalled();
  });

  it('meldet das Kontextmenü des Editors als Ereignis editor-menu', async () => {
    const { app, workbench, open } = await setup();
    const { view } = await open();
    const handler = vi.fn((...[menu]: unknown[]) => {
      (menu as Menu).addItem((entry) => entry.setTitle('Aus dem Plugin'));
    });
    app.workspace.on('editor-menu', handler);
    // Rechtsklick im Editor, dann die Meldung des Main-Prozesses (ohne Layout kennt jsdom keine Stelle).
    const { cm } = view.editor as CodeMirrorEditor;
    cm.posAtCoords = (() => 3) as typeof cm.posAtCoords;
    cm.contentDOM.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }),
    );
    expect(
      await workbench.editorContextMenu.request({
        misspelledWord: '',
        suggestions: [],
        editable: true,
        spellcheckEnabled: true,
      }),
    ).toBe(true);

    expect(handler).toHaveBeenCalledWith(expect.any(Menu), view.editor, view);
    const titles = [...document.querySelectorAll('.menu .menu-item')].map((el) => el.textContent);
    expect(titles.at(-1)).toBe('Aus dem Plugin');
    expect(titles).toContain('Einsetzen');
  });
});

describe('MarkdownView für Plugins (Stufe 3)', () => {
  it('springt mit setEphemeralState zu Zeile, Treffer, Abschnitt und Cursor', async () => {
    const { app, index, open } = await setup();
    const file = await app.vault.create('Lang.md', '# Eins\ntext\n## Zwei\nmehr');
    await index.ensureIndexed(entryOf(file) as VaultFile);
    const { view } = await open('Lang.md');
    view.setEphemeralState({ line: 1 });
    expect(view.editor.getCursor()).toEqual({ line: 1, ch: 0 });
    view.setEphemeralState({ match: { content: view.data, matches: [[7, 11]] } });
    expect(view.editor.getSelection()).toBe('text');
    view.setEphemeralState({ subpath: '#Zwei' });
    expect(view.editor.getCursor()).toEqual({ line: 2, ch: 0 });

    view.editor.setSelection({ line: 0, ch: 2 }, { line: 0, ch: 6 });
    const saved = view.getEphemeralState();
    view.editor.setCursor({ line: 3, ch: 0 });
    view.setEphemeralState(saved);
    expect(view.editor.getSelection()).toBe('Eins');
    view.setEphemeralState({ focus: true });
    expect(view.editor.hasFocus()).toBe(true);
    expect(() => view.setEphemeralState(null)).not.toThrow();
  });

  it('zeigt Plugins Kopfzeile, Teilansicht und Speicherstand des Editors', async () => {
    const { open } = await setup();
    const { view } = await open();
    expect(view.containerEl.contains(view.headerEl)).toBe(true);
    expect(view.headerEl.contains(view.titleContainerEl)).toBe(true);
    expect(view.headerEl.contains(view.actionsEl)).toBe(true);
    expect(view.titleEl.textContent).toBe('Notiz');
    expect(view.inlineTitleEl.textContent).toBe('Notiz');
    expect(view.inlineTitleEl.isConnected).toBe(false);
    expect(view.modes.source).toBe(view.editMode);

    const { editMode } = view;
    expect(editMode.cm).toBe((view.editor as CodeMirrorEditor).cm);
    expect(editMode.editorEl.classList.contains('markdown-source-view')).toBe(true);
    expect((view.editor as CodeMirrorEditor).editorComponent).toBe(editMode);

    expect(view.lastSavedData).toBe('Hallo Welt');
    view.editor.setValue('Neu');
    expect(view.lastSavedData).toBe('Hallo Welt');
    await view.save();
    expect(view.lastSavedData).toBe('Neu');
    expect(view.saving).toBe(false);
  });

  it('folgt Links und Tags aus getClickableTokenAt', async () => {
    const { app, open } = await setup();
    const { view } = await open();
    view.editor.setValue('siehe [[Zwei|dort]] und #thema');
    const editor = view.editor as CodeMirrorEditor;
    const token = editor.getClickableTokenAt({ line: 0, ch: 10 })!;
    expect(token).toMatchObject({ type: 'internal-link', text: 'Zwei', displayText: 'dort' });
    expect(token.start.line).toBe(0);
    expect(editor.getClickableTokenAt({ line: 0, ch: 1 })).toBeNull();

    const openLink = vi.spyOn(app.workspace, 'openLinkText').mockResolvedValue();
    view.editMode.triggerClickableToken(token, 'tab');
    expect(openLink).toHaveBeenCalledExactlyOnceWith('Zwei', 'Notiz.md', 'tab');

    const search = app.internalPlugins.getEnabledPluginById('global-search')!;
    const openSearch = vi.spyOn(search, 'openGlobalSearch' as never);
    view.editMode.triggerClickableToken({ type: 'tag', text: '#thema' });
    expect(openSearch).toHaveBeenCalledExactlyOnceWith('tag:#thema');
  });
});
