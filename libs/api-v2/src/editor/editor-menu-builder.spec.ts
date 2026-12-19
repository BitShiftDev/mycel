// @vitest-environment jsdom
import { history, undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MenuItemOptions } from '../menu/menu';
import {
  buildEditorMenu,
  createEditorMenuActions,
  findMisspelledRange,
  type ClipboardLike,
  type EditorMenuActions,
  type EditorMenuInput,
  type MenuBuilder,
} from './editor-menu-builder';

// jsdom kennt keine Layoutmessung; CodeMirror fragt sie beim ersten Zeichnen.
const empty = () => [];
Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;

const views: EditorView[] = [];

function editor(doc: string, selection?: { anchor: number; head?: number }): EditorView {
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [history()],
      ...(selection ? { selection } : {}),
    }),
    parent: document.body,
  });
  views.push(view);
  return view;
}

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  document.body.replaceChildren();
});

describe('findMisspelledRange', () => {
  const state = (doc: string, selection?: { anchor: number; head?: number }) =>
    EditorState.create({ doc, ...(selection ? { selection } : {}) });

  it('findet das Wort, das die Stelle berührt', () => {
    const doc = 'Ein Tesstwort im Satz.';
    expect(findMisspelledRange(state(doc), 7, 'Tesstwort')).toEqual({ from: 4, to: 13 });
    // Am Anfang und am Ende des Worts zählt noch dazu.
    expect(findMisspelledRange(state(doc), 4, 'Tesstwort')).toEqual({ from: 4, to: 13 });
    expect(findMisspelledRange(state(doc), 13, 'Tesstwort')).toEqual({ from: 4, to: 13 });
  });

  it('nimmt bei mehreren Vorkommen das an der Stelle', () => {
    const doc = 'Fehlr und Fehlr und Fehlr';
    expect(findMisspelledRange(state(doc), 12, 'Fehlr')).toEqual({ from: 10, to: 15 });
    expect(findMisspelledRange(state(doc), 22, 'Fehlr')).toEqual({ from: 20, to: 25 });
  });

  it('sucht in der Zeile der Stelle und in keiner anderen', () => {
    const doc = 'Erste Zeile\nZweite Tesstwort Zeile\nDritte';
    expect(findMisspelledRange(state(doc), 4, 'Tesstwort')).toBeNull();
    expect(findMisspelledRange(state(doc), 20, 'Tesstwort')).toEqual({ from: 19, to: 28 });
  });

  it('trifft nur ganze Wörter', () => {
    expect(findMisspelledRange(state('Rein und Reinn'), 2, 'ein')).toBeNull();
    expect(findMisspelledRange(state('Hausü Haus'), 2, 'Haus')).toBeNull();
    expect(findMisspelledRange(state('(Tesstwort), "Tesstwort"'), 3, 'Tesstwort')).toEqual({
      from: 1,
      to: 10,
    });
  });

  it('greift auf die Auswahl zurück, wenn sie genau das Wort ist', () => {
    const doc = 'Tesstwort und Rest';
    expect(findMisspelledRange(state(doc, { anchor: 0, head: 9 }), 16, 'Tesstwort')).toEqual({
      from: 0,
      to: 9,
    });
    expect(findMisspelledRange(state(doc, { anchor: 0, head: 5 }), 16, 'Tesstwort')).toBeNull();
  });

  it('nimmt ohne Stelle den Cursor und gibt bei leerem Wort nichts zurück', () => {
    expect(findMisspelledRange(state('Ein Tesstwort', { anchor: 6 }), null, 'Tesstwort')).toEqual({
      from: 4,
      to: 13,
    });
    expect(findMisspelledRange(state('Ein Wort'), 2, '')).toBeNull();
    // Stellen außerhalb des Dokuments werden auf den Rand gezogen.
    expect(findMisspelledRange(state('Ein Wort'), 999, 'Wort')).toEqual({ from: 4, to: 8 });
  });
});

/** Zeichnet auf, was ins Menü kommt, ohne DOM. */
function recordMenu(): { menu: MenuBuilder; entries: (string | MenuItemOptions)[] } {
  const entries: (string | MenuItemOptions)[] = [];
  return {
    entries,
    menu: {
      addItem: (item) => entries.push(item),
      addSeparator: () => entries.push('---'),
    },
  };
}

const NOOP: EditorMenuActions = {
  replaceWord: () => undefined,
  addToDictionary: () => undefined,
  cut: () => undefined,
  copy: () => undefined,
  paste: () => undefined,
  selectAll: () => undefined,
};

const BASE: EditorMenuInput = {
  word: '',
  suggestions: [],
  located: true,
  spellcheckEnabled: true,
  hasSelection: false,
  canAddWord: true,
};

function titles(entries: (string | MenuItemOptions)[]): string[] {
  return entries.map((entry) => (typeof entry === 'string' ? entry : String(entry.title)));
}

describe('buildEditorMenu', () => {
  it('zeigt bei einem Fehler Vorschläge, Wörterbuch und die Zwischenablage', () => {
    const { menu, entries } = recordMenu();
    buildEditorMenu(
      menu,
      { ...BASE, word: 'Tesstwort', suggestions: ['Testwort', 'Tastwort'], hasSelection: true },
      NOOP,
    );
    expect(titles(entries)).toEqual([
      'Testwort',
      'Tastwort',
      '---',
      'Zum Wörterbuch hinzufügen',
      '---',
      'Ausschneiden',
      'Kopieren',
      'Einsetzen',
      '---',
      'Alles auswählen',
    ]);
    const cut = entries.find(
      (entry) => typeof entry !== 'string' && entry.title === 'Ausschneiden',
    );
    expect(cut).not.toMatchObject({ disabled: true });
  });

  it('zeigt höchstens fünf Vorschläge', () => {
    const { menu, entries } = recordMenu();
    const suggestions = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((letter) => `Wort ${letter}`);
    buildEditorMenu(menu, { ...BASE, word: 'x', suggestions }, NOOP);
    expect(titles(entries).slice(0, 5)).toEqual(suggestions.slice(0, 5));
    expect(titles(entries)).not.toContain('Wort f');
  });

  it('sagt „Keine Vorschläge“ statt eines leeren Abschnitts', () => {
    const { menu, entries } = recordMenu();
    buildEditorMenu(menu, { ...BASE, word: 'Qzxv', suggestions: [] }, NOOP);
    expect(entries[0]).toMatchObject({ title: 'Keine Vorschläge', label: true });
    expect(titles(entries)).toContain('Zum Wörterbuch hinzufügen');
  });

  it('bietet keine Vorschläge an, wenn das Wort im Text nicht zu finden ist', () => {
    const { menu, entries } = recordMenu();
    buildEditorMenu(
      menu,
      { ...BASE, word: 'Tesstwort', suggestions: ['Testwort'], located: false },
      NOOP,
    );
    expect(titles(entries)).not.toContain('Testwort');
    expect(entries[0]).toMatchObject({ label: true });
    // Ins Wörterbuch geht es auch ohne Stelle.
    expect(titles(entries)).toContain('Zum Wörterbuch hinzufügen');
  });

  it('lässt „Zum Wörterbuch hinzufügen“ weg, wenn es kein Wörterbuch gibt', () => {
    const { menu, entries } = recordMenu();
    buildEditorMenu(menu, { ...BASE, word: 'x', suggestions: ['y'], canAddWord: false }, NOOP);
    expect(titles(entries)).not.toContain('Zum Wörterbuch hinzufügen');
    expect(titles(entries)).toContain('y');
  });

  it('zeigt ohne Fehler nur die Zwischenablage, mit gesperrtem Ausschneiden und Kopieren', () => {
    const { menu, entries } = recordMenu();
    buildEditorMenu(menu, BASE, NOOP);
    expect(titles(entries)).toEqual([
      'Ausschneiden',
      'Kopieren',
      'Einsetzen',
      '---',
      'Alles auswählen',
    ]);
    expect(entries[0]).toMatchObject({ disabled: true });
    expect(entries[1]).toMatchObject({ disabled: true });
    expect(entries[2]).not.toMatchObject({ disabled: true });
  });

  it('sagt in Klartext, wenn die Prüfung ausgeschaltet ist', () => {
    const { menu, entries } = recordMenu();
    buildEditorMenu(menu, { ...BASE, spellcheckEnabled: false }, NOOP);
    expect(entries[0]).toMatchObject({
      title: 'Rechtschreibprüfung ist ausgeschaltet',
      label: true,
    });
    expect(titles(entries)).toContain('Einsetzen');
  });

  it('bietet bei ausgeschalteter Prüfung „Einschalten“ an, wenn es möglich ist', () => {
    const { menu, entries } = recordMenu();
    const enableSpellcheck = vi.fn();
    buildEditorMenu(
      menu,
      { ...BASE, spellcheckEnabled: false, canEnable: true },
      {
        ...NOOP,
        enableSpellcheck,
      },
    );
    expect(titles(entries).slice(0, 2)).toEqual([
      'Rechtschreibprüfung ist ausgeschaltet',
      'Einschalten',
    ]);
    const item = entries.find(
      (entry): entry is MenuItemOptions =>
        typeof entry !== 'string' && entry.title === 'Einschalten',
    );
    item?.onClick?.(new MouseEvent('click'));
    expect(enableSpellcheck).toHaveBeenCalledOnce();
  });

  it('zeigt „Einschalten“ nicht, wenn die Prüfung läuft oder nichts anbietet', () => {
    const on = recordMenu();
    buildEditorMenu(on.menu, { ...BASE, spellcheckEnabled: true, canEnable: true }, NOOP);
    expect(titles(on.entries)).not.toContain('Einschalten');
    const off = recordMenu();
    buildEditorMenu(off.menu, { ...BASE, spellcheckEnabled: false }, NOOP);
    expect(titles(off.entries)).not.toContain('Einschalten');
  });

  it('ruft die Aktion des gewählten Eintrags', () => {
    const actions = {
      replaceWord: vi.fn(),
      addToDictionary: vi.fn(),
      cut: vi.fn(),
      copy: vi.fn(),
      paste: vi.fn(),
      selectAll: vi.fn(),
    };
    const { menu, entries } = recordMenu();
    buildEditorMenu(menu, { ...BASE, word: 'x', suggestions: ['y'], hasSelection: true }, actions);
    for (const entry of entries) {
      if (typeof entry !== 'string') void entry.onClick(new MouseEvent('click'));
    }
    expect(actions.replaceWord).toHaveBeenCalledWith('y');
    expect(actions.addToDictionary).toHaveBeenCalledOnce();
    expect(actions.cut).toHaveBeenCalledOnce();
    expect(actions.copy).toHaveBeenCalledOnce();
    expect(actions.paste).toHaveBeenCalledOnce();
    expect(actions.selectAll).toHaveBeenCalledOnce();
  });
});

describe('createEditorMenuActions', () => {
  function actionsFor(
    view: EditorView,
    word: string,
    range: { from: number; to: number } | null,
    clipboard: ClipboardLike | null = null,
  ) {
    const onError = vi.fn();
    const addWord = vi.fn();
    return {
      onError,
      addWord,
      actions: createEditorMenuActions({
        view,
        word,
        range,
        clipboard: () => clipboard,
        addWord,
        onError,
      }),
    };
  }

  function memoryClipboard(initial = ''): ClipboardLike & { text: string } {
    const clipboard = {
      text: initial,
      readText: () => Promise.resolve(clipboard.text),
      writeText: (text: string) => {
        clipboard.text = text;
        return Promise.resolve();
      },
    };
    return clipboard;
  }

  it('ersetzt das Wort und lässt sich mit Rückgängig zurücknehmen', () => {
    const view = editor('Ein Tesstwort im Satz.');
    const { actions } = actionsFor(view, 'Tesstwort', { from: 4, to: 13 });
    actions.replaceWord('Testwort');
    expect(view.state.doc.toString()).toBe('Ein Testwort im Satz.');
    // Der Cursor steht hinter dem neuen Wort.
    expect(view.state.selection.main.head).toBe(12);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Ein Tesstwort im Satz.');
  });

  it('ersetzt nur das gemeldete Vorkommen', () => {
    const view = editor('Fehlr und Fehlr');
    actionsFor(view, 'Fehlr', { from: 10, to: 15 }).actions.replaceWord('Fehler');
    expect(view.state.doc.toString()).toBe('Fehlr und Fehler');
  });

  it('ersetzt nichts, wenn der Text sich seit dem Öffnen verschoben hat', () => {
    const view = editor('Ein Tesstwort im Satz.');
    const { actions } = actionsFor(view, 'Tesstwort', { from: 4, to: 13 });
    view.dispatch({ changes: { from: 0, insert: 'Hier: ' } });
    actions.replaceWord('Testwort');
    expect(view.state.doc.toString()).toBe('Hier: Ein Tesstwort im Satz.');
  });

  it('ersetzt nichts, wenn das Wort inzwischen weg ist', () => {
    const view = editor('Ein Tesstwort im Satz.');
    const { actions } = actionsFor(view, 'Tesstwort', { from: 4, to: 13 });
    view.dispatch({ changes: { from: 4, to: 13, insert: 'Wort' } });
    actions.replaceWord('Testwort');
    expect(view.state.doc.toString()).toBe('Ein Wort im Satz.');
  });

  it('nimmt ein Wort ins Wörterbuch auf', () => {
    const view = editor('Ein Tesstwort');
    const { actions, addWord } = actionsFor(view, 'Tesstwort', null);
    actions.addToDictionary();
    expect(addWord).toHaveBeenCalledOnce();
  });

  it('kopiert und schneidet die Auswahl über die Zwischenablage', async () => {
    const view = editor('Ein Wort im Satz', { anchor: 4, head: 8 });
    const clipboard = memoryClipboard();
    const { actions, onError } = actionsFor(view, '', null, clipboard);
    actions.copy();
    await vi.waitFor(() => expect(clipboard.text).toBe('Wort'));
    expect(view.state.doc.toString()).toBe('Ein Wort im Satz');
    clipboard.text = '';
    actions.cut();
    await vi.waitFor(() => expect(view.state.doc.toString()).toBe('Ein  im Satz'));
    expect(clipboard.text).toBe('Wort');
    expect(onError).not.toHaveBeenCalled();
  });

  it('schneidet nichts aus, wenn die Zwischenablage scheitert', async () => {
    const view = editor('Ein Wort', { anchor: 4, head: 8 });
    const failing: ClipboardLike = {
      readText: () => Promise.reject(new Error('verweigert')),
      writeText: () => Promise.reject(new Error('verweigert')),
    };
    const { actions, onError } = actionsFor(view, '', null, failing);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    actions.cut();
    await vi.waitFor(() =>
      expect(onError).toHaveBeenCalledWith('Ausschneiden ist gescheitert.', expect.any(Error)),
    );
    expect(view.state.doc.toString()).toBe('Ein Wort');
  });

  it('setzt den Text der Zwischenablage an die Stelle der Auswahl ein', async () => {
    const view = editor('Ein Wort', { anchor: 4, head: 8 });
    const { actions } = actionsFor(view, '', null, memoryClipboard('Satz\nzwei'));
    actions.paste();
    await vi.waitFor(() => expect(view.state.doc.toString()).toBe('Ein Satz\nzwei'));
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Ein Wort');
  });

  it('meldet eine fehlende Zwischenablage in Klartext', () => {
    const view = editor('Ein Wort', { anchor: 0, head: 3 });
    const { actions, onError } = actionsFor(view, '', null, null);
    actions.paste();
    actions.copy();
    expect(onError).toHaveBeenCalledWith('Die Zwischenablage ist nicht verfügbar.');
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('wählt alles aus', () => {
    const view = editor('Ein Wort');
    actionsFor(view, '', null).actions.selectAll();
    expect(view.state.selection.main).toMatchObject({ from: 0, to: 8 });
  });
});
