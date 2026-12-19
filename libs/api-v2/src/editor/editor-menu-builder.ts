import { EditorSelection, type EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { MAX_SPELL_SUGGESTIONS, type SpellContextMenuRequest } from '@mycel/core';
import type { IconRegistry } from '../icons/icon-registry';
import { Menu, type MenuItemOptions } from '../menu/menu';
import { showNotice } from '../notice/notice';
import type { EditorMenuContributor, SpellMenuActions } from './editor-context-menu';
import type { MarkdownView } from './markdown-view';

/** Ein Textbereich im Dokument. */
export interface TextRange {
  readonly from: number;
  readonly to: number;
}

const LETTER_BEFORE = /[\p{L}\p{N}\p{M}]$/u;
const LETTER_AFTER = /^[\p{L}\p{N}\p{M}]/u;

/**
 * Findet das Wort, das Chromium als Fehler gemeldet hat, im Text: das Vorkommen in der Zeile, das
 * die Stelle `pos` berührt (am Ende des Worts zählt noch dazu). Ganze Wörter, damit „ein“ nicht in
 * „Rein“ trifft. Findet sich nichts, gilt die Auswahl, falls sie genau das Wort ist: Chromium
 * markiert das Wort beim Rechtsklick. `null`, wenn die Stelle nicht eindeutig ist, dann ersetzt
 * das Menü lieber nichts als das falsche Wort.
 */
export function findMisspelledRange(
  state: EditorState,
  pos: number | null,
  word: string,
): TextRange | null {
  if (word === '') return null;
  const head = Math.max(0, Math.min(pos ?? state.selection.main.head, state.doc.length));
  const line = state.doc.lineAt(head);
  const offset = head - line.from;
  let index = line.text.indexOf(word);
  while (index !== -1) {
    const end = index + word.length;
    const whole =
      !LETTER_BEFORE.test(line.text.slice(0, index)) && !LETTER_AFTER.test(line.text.slice(end));
    if (whole && index <= offset && offset <= end) {
      return { from: line.from + index, to: line.from + end };
    }
    index = line.text.indexOf(word, index + 1);
  }
  const selection = state.selection.main;
  if (!selection.empty && state.sliceDoc(selection.from, selection.to) === word) {
    return { from: selection.from, to: selection.to };
  }
  return null;
}

/** Was der Menüaufbau wissen muss; alles andere sind die Aktionen. */
export interface EditorMenuInput {
  /** Das falsch geschriebene Wort; leer ohne Fehler. */
  readonly word: string;
  readonly suggestions: readonly string[];
  /** Ob das Wort im Text gefunden wurde, nur dann lässt es sich ersetzen. */
  readonly located: boolean;
  readonly spellcheckEnabled: boolean;
  readonly hasSelection: boolean;
  /** Ob es ein eigenes Wörterbuch gibt. */
  readonly canAddWord: boolean;
  /** Ob sich die Prüfung aus dem Menü einschalten lässt. */
  readonly canEnable?: boolean;
}

export interface EditorMenuActions {
  replaceWord(suggestion: string): void;
  addToDictionary(): void;
  /** Schaltet die Rechtschreibprüfung ein. */
  enableSpellcheck?(): void;
  cut(): void;
  copy(): void;
  paste(): void;
  selectAll(): void;
}

/** Der Teil von {@link Menu}, den der Aufbau braucht; eine Attrappe genügt für Tests. */
export interface MenuBuilder {
  addItem(item: MenuItemOptions): unknown;
  addSeparator(): unknown;
}

/**
 * Baut den eigenen Teil des Menüs: bei einem Fehler oben bis zu fünf Vorschläge und „Zum
 * Wörterbuch hinzufügen“, bei ausgeschalteter Prüfung ein Hinweis, darunter die Zwischenablage.
 * Gibt es keine Vorschläge, steht das in Klartext da statt eines leeren Abschnitts.
 *
 * „Für diese Sitzung ignorieren“ fehlt mit Absicht: Chromium kennt kein Ignorieren auf Zeit, nur das
 * eigene Wörterbuch auf der Festplatte. Ein Wort dort aufzunehmen und beim Beenden wieder zu
 * entfernen, hinterließe es nach einem Absturz für immer darin.
 */
export function buildEditorMenu(
  menu: MenuBuilder,
  input: EditorMenuInput,
  actions: EditorMenuActions,
): void {
  if (input.word !== '') {
    const suggestions = input.located ? input.suggestions.slice(0, MAX_SPELL_SUGGESTIONS) : [];
    if (suggestions.length === 0) {
      menu.addItem({
        title: input.located ? 'Keine Vorschläge' : 'Das Wort ließ sich im Text nicht finden',
        label: true,
        onClick: () => undefined,
      });
    }
    for (const suggestion of suggestions) {
      menu.addItem({ title: suggestion, onClick: () => actions.replaceWord(suggestion) });
    }
    if (input.canAddWord) {
      menu.addSeparator();
      menu.addItem({
        title: 'Zum Wörterbuch hinzufügen',
        onClick: () => actions.addToDictionary(),
      });
    }
    menu.addSeparator();
  } else if (!input.spellcheckEnabled) {
    menu.addItem({
      title: 'Rechtschreibprüfung ist ausgeschaltet',
      label: true,
      onClick: () => undefined,
    });
    if (input.canEnable) {
      menu.addItem({ title: 'Einschalten', onClick: () => actions.enableSpellcheck?.() });
    }
    menu.addSeparator();
  }
  menu.addItem({
    title: 'Ausschneiden',
    disabled: !input.hasSelection,
    onClick: () => actions.cut(),
  });
  menu.addItem({
    title: 'Kopieren',
    disabled: !input.hasSelection,
    onClick: () => actions.copy(),
  });
  menu.addItem({ title: 'Einsetzen', onClick: () => actions.paste() });
  menu.addSeparator();
  menu.addItem({ title: 'Alles auswählen', onClick: () => actions.selectAll() });
}

/** Der Teil der Zwischenablage, den der Editor braucht (`navigator.clipboard`). */
export interface ClipboardLike {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
}

/**
 * Aktionen des Menüs auf einem Editor. Sie lesen die Auswahl erst beim Klick, weil sich der Text
 * seit dem Öffnen geändert haben kann, und rufen den Fokus zurück, den das Menü genommen hat.
 */
export function createEditorMenuActions(options: {
  readonly view: EditorView;
  readonly word: string;
  readonly clipboard: () => ClipboardLike | null;
  readonly range: TextRange | null;
  readonly addWord?: () => void;
  readonly enable?: () => void;
  readonly onError: (message: string, error?: unknown) => void;
}): EditorMenuActions {
  const { view } = options;
  const clipboard = (): ClipboardLike | null => {
    const found = options.clipboard();
    if (!found) options.onError('Die Zwischenablage ist nicht verfügbar.');
    return found;
  };
  return {
    replaceWord(suggestion) {
      // Hat sich der Text seit dem Öffnen verschoben, steht das Wort nicht mehr dort: lieber
      // nichts ersetzen als das falsche Stück.
      const range = options.range;
      if (!range || view.state.sliceDoc(range.from, range.to) !== options.word) return;
      view.dispatch({
        changes: { from: range.from, to: range.to, insert: suggestion },
        selection: { anchor: range.from + suggestion.length },
        userEvent: 'input.spellcheck',
        scrollIntoView: true,
      });
      view.focus();
    },
    addToDictionary() {
      options.addWord?.();
      view.focus();
    },
    enableSpellcheck() {
      options.enable?.();
      view.focus();
    },
    cut() {
      const { from, to } = view.state.selection.main;
      const target = clipboard();
      if (from === to || !target) return;
      const text = view.state.sliceDoc(from, to);
      void target.writeText(text).then(
        () => {
          // Erst löschen, wenn der Text in der Zwischenablage liegt.
          const main = view.state.selection.main;
          if (view.state.sliceDoc(main.from, main.to) !== text) return;
          view.dispatch({
            changes: { from: main.from, to: main.to },
            userEvent: 'delete.cut',
            scrollIntoView: true,
          });
        },
        (error: unknown) => options.onError('Ausschneiden ist gescheitert.', error),
      );
      view.focus();
    },
    copy() {
      const { from, to } = view.state.selection.main;
      const target = clipboard();
      if (from === to || !target) return;
      void target
        .writeText(view.state.sliceDoc(from, to))
        .catch((error: unknown) => options.onError('Kopieren ist gescheitert.', error));
      view.focus();
    },
    paste() {
      const target = clipboard();
      if (!target) return;
      void target.readText().then(
        (text) => {
          if (text === '') return;
          view.dispatch({
            ...view.state.replaceSelection(text),
            userEvent: 'input.paste',
            scrollIntoView: true,
          });
          view.focus();
        },
        (error: unknown) => options.onError('Einsetzen ist gescheitert.', error),
      );
      view.focus();
    },
    selectAll() {
      view.dispatch({ selection: EditorSelection.single(0, view.state.doc.length) });
      view.focus();
    },
  };
}

/**
 * Zeigt das Menü für einen Rechtsklick: den eigenen Teil, dann die Beiträge von Plugins. Wird nur
 * von {@link EditorContextMenu} nachgeladen.
 */
export function showEditorMenu(options: {
  readonly pending: {
    readonly view: MarkdownView;
    readonly editorView: EditorView;
    readonly x: number;
    readonly y: number;
    readonly pos: number | null;
  };
  readonly request: SpellContextMenuRequest;
  readonly icons: IconRegistry | undefined;
  readonly spell: SpellMenuActions | null;
  readonly contributors: readonly EditorMenuContributor[];
}): Menu {
  const { pending, request } = options;
  const { view, editorView } = pending;
  const document = editorView.dom.ownerDocument;
  const word = request.misspelledWord;
  const range = findMisspelledRange(editorView.state, pending.pos, word);
  const domSelection = document.getSelection();
  const hasSelection =
    !editorView.state.selection.main.empty ||
    (domSelection !== null &&
      !domSelection.isCollapsed &&
      editorView.contentDOM.contains(domSelection.anchorNode));

  const spell = options.spell;
  const actions = createEditorMenuActions({
    view: editorView,
    word,
    range,
    clipboard: () => document.defaultView?.navigator.clipboard ?? null,
    ...(spell && word !== ''
      ? {
          addWord: () => {
            void Promise.resolve(spell.addWord(word, document)).catch((error: unknown) => {
              console.error('Wort nicht ins Wörterbuch aufgenommen:', error);
              showNotice(document, 'Das Wort ließ sich nicht ins Wörterbuch aufnehmen.');
            });
          },
        }
      : {}),
    ...(spell?.enable
      ? {
          enable: () => {
            void Promise.resolve(spell.enable?.(document)).catch((error: unknown) => {
              console.error('Rechtschreibprüfung nicht eingeschaltet:', error);
              showNotice(document, 'Die Rechtschreibprüfung ließ sich nicht einschalten.');
            });
          },
        }
      : {}),
    onError: (message, error) => {
      if (error !== undefined) console.error(message, error);
      showNotice(document, message);
    },
  });

  const menu = new Menu(options.icons);
  buildEditorMenu(
    menu,
    {
      word,
      suggestions: request.suggestions,
      located: range !== null,
      spellcheckEnabled: request.spellcheckEnabled,
      hasSelection,
      canAddWord: spell !== null,
      canEnable: spell?.enable !== undefined,
    },
    actions,
  );
  if (options.contributors.length > 0) {
    menu.addSeparator();
    for (const contribute of options.contributors) {
      try {
        contribute(menu, { view });
      } catch (error) {
        console.error('Fehler beim Ergänzen des Editor-Menüs:', error);
      }
    }
  }
  // Nach Escape oder Klick daneben gehört der Fokus wieder dem Text.
  menu.onHide(() => editorView.focus());
  menu.showAtPosition({ x: pending.x, y: pending.y }, document);
  return menu;
}
