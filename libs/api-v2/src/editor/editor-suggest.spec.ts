// @vitest-environment jsdom
import { MemoryVaultAdapter, Vault, WorkspaceLayout } from '@mycel/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Keymap } from '../keymap/keymap';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import {
  EditorSuggest,
  EditorSuggestRegistry,
  type EditorSuggestContext,
  type EditorSuggestTrigger,
} from './editor-suggest';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from './markdown-view';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Löst nach `char` am Zeilenanfang oder nach Leerraum aus und schlägt passende Wörter vor. */
class WordSuggest extends EditorSuggest<string> {
  readonly chosen: [string, EditorSuggestContext][] = [];
  words: readonly string[] = ['Apfel', 'Banane', 'Birne'];
  pending: (() => void)[] = [];
  async = false;

  constructor(
    keymap: Keymap,
    private readonly char: string,
  ) {
    super({ document, keymap });
  }

  onTrigger(view: MarkdownView, cursor: number): EditorSuggestTrigger | null {
    const line = view.editorView.state.doc.lineAt(cursor);
    const before = line.text.slice(0, cursor - line.from);
    const match = new RegExp(`(?:^|\\s)\\${this.char}(\\S*)$`).exec(before);
    if (!match) return null;
    const query = match[1] ?? '';
    return { from: cursor - query.length - 1, to: cursor, query };
  }

  protected getSuggestions({ query }: EditorSuggestContext): readonly string[] | Promise<string[]> {
    const result = this.words.filter((word) => word.toLowerCase().startsWith(query.toLowerCase()));
    if (!this.async) return result;
    return new Promise((resolve) => this.pending.push(() => resolve(result)));
  }

  protected renderSuggestion(value: string, el: HTMLElement): void {
    el.textContent = value;
  }

  protected selectSuggestion(value: string, _event: unknown, context: EditorSuggestContext) {
    this.chosen.push([value, context]);
    context.view.editorView.dispatch({
      changes: { from: context.from, to: context.to, insert: value },
    });
  }
}

async function setup(initial = '') {
  const adapter = new MemoryVaultAdapter({ 'Notiz.md': initial });
  const vault = new Vault(adapter);
  await vault.load();
  const keymap = new Keymap({ isMac: false });
  const suggests = new EditorSuggestRegistry(keymap);
  const views = new ViewRegistry();
  views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault, { suggests }));
  views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);
  const leaf = await workspace.openFile('Notiz.md');
  const view = leaf.view as MarkdownView;
  const detach = keymap.attach(document);

  /** Tippt Text an der Cursorstelle, wie CodeMirror es bei Tastatureingaben meldet. */
  const type = (insert: string) => {
    const head = view.editorView.state.selection.main.head;
    view.editorView.dispatch({
      changes: { from: head, insert },
      selection: { anchor: head + insert.length },
      userEvent: 'input.type',
    });
  };
  /** Tastendruck im Editor; geht wie im Fenster vom Editor zum Dokument. */
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true, ...init });
    view.editorView.contentDOM.dispatchEvent(event);
    return event;
  };
  const items = () =>
    [...document.querySelectorAll('.suggestion-container .suggestion-item')].map(
      (el) => el.textContent,
    );
  const selected = () =>
    document.querySelector('.suggestion-container .is-selected')?.textContent ?? null;
  const text = () => view.editorView.state.doc.toString();
  return { keymap, suggests, view, type, press, items, selected, text, detach };
}

describe('EditorSuggestRegistry', () => {
  it('öffnet beim Tippen die Liste des ersten passenden Anbieters', async () => {
    const { keymap, suggests, type, items, view } = await setup();
    const slash = new WordSuggest(keymap, '/');
    const at = new WordSuggest(keymap, '@');
    suggests.register(at);
    suggests.register(slash);

    type('Text /');
    expect(items()).toEqual(['Apfel', 'Banane', 'Birne']);
    expect(suggests.activeProvider).toBe(slash);
    expect(slash.context).toMatchObject({ from: 5, to: 6, query: '', view });
    expect(document.querySelector('.suggestion-container > .suggestion')).not.toBeNull();

    type('b');
    expect(items()).toEqual(['Banane', 'Birne']);
    expect(slash.context?.query).toBe('b');

    type(' ');
    expect(items()).toEqual([]);
    expect(suggests.activeProvider).toBeNull();
  });

  it('gibt Pfeile, Eingabe und Tab der Liste statt dem Editor', async () => {
    const { keymap, suggests, type, press, selected, text } = await setup();
    const words = new WordSuggest(keymap, '/');
    suggests.register(words);

    type('/b');
    expect(selected()).toBe('Banane');
    const down = press('ArrowDown');
    expect(down.defaultPrevented).toBe(true);
    expect(selected()).toBe('Birne');

    press('Enter');
    expect(words.chosen.map(([value]) => value)).toEqual(['Birne']);
    expect(text()).toBe('Birne');
    expect(words.context).toBeNull();
    expect(document.querySelector('.suggestion-container')).toBeNull();

    type(' /a');
    press('Tab');
    expect(text()).toBe('Birne Apfel');
  });

  it('schließt mit Escape und öffnet erst beim nächsten Tippen wieder', async () => {
    const { keymap, suggests, type, press, items, view } = await setup();
    suggests.register(new WordSuggest(keymap, '/'));

    type('/');
    const escape = press('Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(items()).toEqual([]);

    view.editorView.dispatch({ selection: { anchor: 0 } });
    view.editorView.dispatch({ selection: { anchor: 1 } });
    expect(items()).toEqual([]);

    type('a');
    expect(items()).toEqual(['Apfel']);
  });

  it('prüft eine offene Liste bei Cursorbewegungen, öffnet aber nicht ohne Tippen', async () => {
    const { keymap, suggests, type, items, view } = await setup('/b Text');
    suggests.register(new WordSuggest(keymap, '/'));

    view.editorView.dispatch({ selection: { anchor: 2 }, userEvent: 'select' });
    expect(items()).toEqual([]);

    view.editorView.dispatch({ selection: { anchor: 7 } });
    type(' /');
    expect(items()).toHaveLength(3);
    view.editorView.dispatch({ selection: { anchor: 2 } });
    expect(items()).toEqual(['Banane', 'Birne']);
    view.editorView.dispatch({ selection: { anchor: 4 } });
    expect(items()).toEqual([]);
  });

  it('zeigt bei asynchronen Vorschlägen nur die Antwort zum letzten Auslöser', async () => {
    const { keymap, suggests, type, items, view } = await setup();
    const words = new WordSuggest(keymap, '/');
    words.async = true;
    suggests.register(words);

    type('/a');
    view.editorView.dispatch({
      changes: { from: 1, to: 2, insert: 'b' },
      selection: { anchor: 2 },
      userEvent: 'input.type',
    });
    const [first, second] = words.pending;
    second?.();
    await flush();
    expect(items()).toEqual(['Banane', 'Birne']);
    first?.();
    await flush();
    expect(items()).toEqual(['Banane', 'Birne']);
  });

  it('liest Anbieter aus Funktionen bei jeder Prüfung und schließt beim Abmelden', async () => {
    const { keymap, suggests, type, items } = await setup();
    const list: WordSuggest[] = [];
    const registration = suggests.register(() => list);

    type('/');
    expect(items()).toEqual([]);
    list.push(new WordSuggest(keymap, '/'));
    type('a');
    expect(items()).toEqual(['Apfel']);

    registration.dispose();
    expect(items()).toEqual([]);
    expect(suggests.providers()).toEqual([]);
  });

  it('übergeht fehlerhafte Anbieter und schließt in der Leseansicht', async () => {
    const { keymap, suggests, type, items, view } = await setup();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    suggests.register({
      onTrigger: () => {
        throw new Error('kaputt');
      },
      open: () => undefined,
      close: () => undefined,
      isOpen: false,
      openScope: null,
    });
    suggests.register(new WordSuggest(keymap, '/'));

    type('/');
    expect(items()).toHaveLength(3);
    expect(error).toHaveBeenCalled();

    suggests.close(view);
    expect(items()).toEqual([]);
    error.mockRestore();
  });

  it('übergibt Tasten ohne passenden Listener an CodeMirror und den Keymap', async () => {
    const { keymap, suggests, type, press } = await setup();
    suggests.register(new WordSuggest(keymap, '/'));
    const root = vi.fn(() => false);
    keymap.rootScope.register(['Mod'], 'K', root);

    type('/');
    const event = press('k', { ctrlKey: true, code: 'KeyK' });
    expect(root).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });
});
