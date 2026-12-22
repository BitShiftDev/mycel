// @vitest-environment jsdom
import {
  MARKDOWN_VIEW_TYPE,
  MarkdownView as MarkdownRuntime,
  MemoryVaultAdapter,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { Plugin } from '../api/plugin';
import type { CodeMirrorEditor } from '../editor/codemirror-editor';
import type { Editor, EditorPosition } from '../editor/editor';
import { createObsidianModule } from '../obsidian-module';
import type { TFile } from '../vault/files';
import { MarkdownView } from '../workspace/markdown-view';
import {
  EditorSuggest,
  type EditorSuggestContext,
  type EditorSuggestTriggerInfo,
} from './editor-suggest';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

const flush = () => new Promise((resolve) => setTimeout(resolve));

class TestPlugin extends Plugin {}

const MANIFEST = {
  id: 'test',
  name: 'Test',
  author: '',
  version: '1.0.0',
  minAppVersion: '1.0.0',
  description: '',
};

/** Wie das Beispiel in `obsidian.d.ts`: `@` und Wortzeichen davor bis zum Cursor. */
class PeopleSuggest extends EditorSuggest<string> {
  people = ['Ada', 'Alan', 'Grace'];
  triggers: [EditorPosition, TFile | null][] = [];
  closed = 0;
  async = false;

  onTrigger(cursor: EditorPosition, editor: Editor, file: TFile | null) {
    this.triggers.push([cursor, file]);
    const match = editor
      .getLine(cursor.line)
      .slice(0, cursor.ch)
      .match(/@(\w*)$/);
    if (!match) return null;
    const info: EditorSuggestTriggerInfo = {
      start: { line: cursor.line, ch: cursor.ch - match[0].length },
      end: cursor,
      query: match[1] ?? '',
    };
    return info;
  }

  getSuggestions(context: EditorSuggestContext): string[] | Promise<string[]> {
    const result = this.people.filter((name) => name.toLowerCase().startsWith(context.query));
    return this.async ? Promise.resolve(result) : result;
  }

  renderSuggestion(value: string, el: HTMLElement): void {
    el.textContent = value;
  }

  selectSuggestion(value: string): void {
    const context = this.context;
    if (!context) return;
    context.editor.replaceRange(`[[${value}]]`, context.start, context.end);
  }

  override close(): void {
    this.closed++;
    super.close();
  }
}

async function setup() {
  document.body.innerHTML = '<div class="workspace"></div>';
  const adapter = new MemoryVaultAdapter({ 'Notiz.md': '' });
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
    isMac: false,
  });
  // Wie das interne Plugin des Editors in libs/ui.
  workbench.views.register(
    MARKDOWN_VIEW_TYPE,
    (leaf) =>
      new MarkdownRuntime(leaf, model, {
        extensions: workbench.editorExtensions,
        suggests: workbench.editorSuggests,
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
  const detach = workbench.keymap.attach(document);

  const leaf = app.workspace.getLeaf();
  await leaf.openFile(app.vault.getFileByPath('Notiz.md')!);
  const view = leaf.view as MarkdownView;
  const cm = (view.editor as CodeMirrorEditor).cm;

  const type = (insert: string) => {
    const head = cm.state.selection.main.head;
    cm.dispatch({
      changes: { from: head, insert },
      selection: { anchor: head + insert.length },
      userEvent: 'input.type',
    });
  };
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    cm.contentDOM.dispatchEvent(event);
    return event;
  };
  const items = () =>
    [...document.querySelectorAll('.suggestion-container .suggestion-item')].map(
      (el) => el.textContent,
    );
  return { app, plugin, workbench, view, cm, type, press, items, detach };
}

describe('EditorSuggest', () => {
  it('fragt onTrigger mit Zeile und Zeichen und zeigt die Vorschläge', async () => {
    const { app, plugin, view, type, items } = await setup();
    const suggest = new PeopleSuggest(app);
    plugin.registerEditorSuggest(suggest);
    expect(app.workspace.editorSuggest.suggests).toEqual([suggest]);

    type('Hallo\nmit @a');
    expect(suggest.triggers.at(-1)).toEqual([{ line: 1, ch: 6 }, view.file]);
    expect(items()).toEqual(['Ada', 'Alan']);
    expect(suggest.context).toMatchObject({
      start: { line: 1, ch: 4 },
      end: { line: 1, ch: 6 },
      query: 'a',
      editor: view.editor,
      file: view.file,
    });
  });

  it('wählt mit Pfeilen und Eingabe; ersetzter Text schließt die Liste', async () => {
    const { app, plugin, view, type, press, items } = await setup();
    const suggest = new PeopleSuggest(app);
    plugin.registerEditorSuggest(suggest);

    type('@');
    press('ArrowDown');
    press('Enter');
    expect(view.editor.getValue()).toBe('[[Alan]]');
    expect(items()).toEqual([]);
    expect(suggest.context).toBeNull();

    type(' @g');
    press('Tab');
    expect(view.editor.getValue()).toBe('[[Alan]] [[Grace]]');
  });

  it('ruft bei Escape close() des Plugins und beachtet limit und Anweisungen', async () => {
    const { app, plugin, type, press, items } = await setup();
    const suggest = new PeopleSuggest(app);
    suggest.limit = 1;
    suggest.setInstructions([{ command: '↵', purpose: 'Einfügen' }]);
    plugin.registerEditorSuggest(suggest);

    type('@');
    expect(items()).toEqual(['Ada']);
    expect(document.querySelector('.suggestion-container .prompt-instruction')?.textContent).toBe(
      '↵Einfügen',
    );
    const closed = suggest.closed;
    expect(press('Escape').defaultPrevented).toBe(true);
    expect(suggest.closed).toBe(closed + 1);
    expect(items()).toEqual([]);
  });

  it('zeigt asynchrone Vorschläge und lässt Plugins eigene Tasten anmelden', async () => {
    const { app, plugin, type, press, items } = await setup();
    const suggest = new PeopleSuggest(app);
    suggest.async = true;
    const home = vi.fn(() => false);
    suggest.scope.register([], 'Home', home);
    plugin.registerEditorSuggest(suggest);

    type('@g');
    expect(items()).toEqual([]);
    await flush();
    expect(items()).toEqual(['Grace']);
    expect(press('Home').defaultPrevented).toBe(true);
    expect(home).toHaveBeenCalledOnce();
  });

  it('folgt Änderungen an editorSuggest.suggests und räumt beim Entladen auf', async () => {
    const { app, plugin, type, items } = await setup();
    const first = new PeopleSuggest(app);
    const second = new PeopleSuggest(app);
    second.people = ['Zweite'];
    plugin.registerEditorSuggest(first);
    // Wie manche Plugins: eigene Liste nach vorn, ohne registerEditorSuggest.
    app.workspace.editorSuggest.suggests.unshift(second);

    type('@');
    expect(items()).toEqual(['Zweite']);
    type(' x');
    app.workspace.editorSuggest.suggests.shift();

    type(' @');
    expect(items()).toEqual(['Ada', 'Alan', 'Grace']);
    plugin.unload();
    expect(items()).toEqual([]);
    expect(app.workspace.editorSuggest.suggests).toEqual([]);
  });

  it('steht im Modul obsidian bereit', async () => {
    const { app } = await setup();
    const module = createObsidianModule() as Record<string, unknown>;
    // Ein Stellvertreter für ES5-Unterklassen, aber dieselbe Klasse.
    expect((module['EditorSuggest'] as typeof EditorSuggest).prototype).toBe(
      EditorSuggest.prototype,
    );
    expect(app.workspace.editorSuggest.suggests).toEqual([]);
  });

  it('zeigt über trigger die Liste ohne Eingabe, nur auf Wunsch auch geschlossen', async () => {
    const { app, plugin, view, type, items } = await setup();
    const suggest = new PeopleSuggest(app);
    type('@g');
    plugin.registerEditorSuggest(suggest);
    expect(suggest.trigger(view.editor, view.file)).toBe(false);
    expect(items()).toEqual([]);
    expect(suggest.trigger(view.editor, view.file, true)).toBe(true);
    expect(items()).toEqual(['Grace']);
    expect(suggest.isOpen).toBe(true);
    expect(suggest.suggestions.values).toEqual(['Grace']);
    suggest.close();
    expect(suggest.isOpen).toBe(false);
  });
});
