import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { SpellContextMenuRequest } from '@mycel/core';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import type { IconRegistry } from '../icons/icon-registry';
import type { Menu } from '../menu/menu';
import type { MarkdownView } from './markdown-view';

/** Was ein Beitrag zum Editor-Menü über den Editor erfährt. */
export interface EditorMenuContext {
  readonly view: MarkdownView;
}

/**
 * Hängt Einträge an das Kontextmenü des Editors; Plugins kennen das als Ereignis `editor-menu`.
 * Beiträge stehen unter dem Block aus Rechtschreibung und Zwischenablage, getrennt durch eine Linie.
 */
export type EditorMenuContributor = (menu: Menu, context: EditorMenuContext) => void;

/** Was die App fürs Menü leistet, das der Editor selbst nicht kann (er kennt Chromium nicht). */
export interface SpellMenuActions {
  /**
   * Nimmt ein Wort ins eigene Wörterbuch auf. `document` gehört dem Fenster des Editors, damit der
   * Hinweis dort erscheint, auch in einem Popout.
   */
  addWord(word: string, document: Document): void | Promise<void>;
  /**
   * Schaltet die Rechtschreibprüfung ein; das Menü bietet es an, solange sie aus ist. Ohne diese
   * Funktion sagt das Menü nur, dass sie ausgeschaltet ist.
   */
  enable?(document: Document): void | Promise<void>;
}

/** Der Rechtsklick im DOM, der auf die Meldung des Main-Prozesses wartet. */
interface PendingContextMenu {
  readonly view: MarkdownView;
  readonly editorView: EditorView;
  readonly x: number;
  readonly y: number;
  /** Textstelle unter dem Zeiger; `null`, wenn der Editor keine fand. */
  readonly pos: number | null;
  readonly at: number;
}

/** So lange gilt ein Rechtsklick als der, auf den die Meldung des Main-Prozesses antwortet. */
const PENDING_MS = 1000;

/**
 * Kontextmenü des Markdown-Editors (Bauplan 9.1, Rechtschreibprüfung, Schritt 3): Vorschläge,
 * „Zum Wörterbuch hinzufügen“ und die Zwischenablage als reines DOM-Menü statt eines nativen.
 *
 * Zwei Ereignisse gehören zusammen: erst das `contextmenu` im DOM, dessen Ort und Textstelle der
 * Editor festhält, dann die Meldung des Main-Prozesses mit Wort und Vorschlägen. Der Editor ruft
 * deshalb kein `preventDefault`; sonst erfährt der Main-Prozess nichts. Der Rest (Aufbau, Ersetzen,
 * Zwischenablage) liegt in `editor-menu-builder.ts` und lädt erst beim ersten Menü, damit das
 * Startbundle klein bleibt.
 */
export class EditorContextMenu {
  private readonly contributors = new Set<EditorMenuContributor>();
  private spell: SpellMenuActions | null = null;
  private pending: PendingContextMenu | null = null;
  private open: Menu | null = null;

  constructor(
    private readonly options: { readonly icons?: IconRegistry; readonly now?: () => number } = {},
  ) {}

  /** Meldet einen Beitrag an (`editor-menu` der Plugins). */
  add(contributor: EditorMenuContributor): Disposable {
    this.contributors.add(contributor);
    return toDisposable(() => void this.contributors.delete(contributor));
  }

  /** Stellt die Wörterbuch-Funktion bereit; ohne sie fehlt „Zum Wörterbuch hinzufügen“. */
  provideSpellActions(actions: SpellMenuActions): Disposable {
    this.spell = actions;
    return toDisposable(() => {
      if (this.spell === actions) this.spell = null;
    });
  }

  /** Merkt sich Rechtsklicks im Text eines Editors, ohne sie zu verbrauchen. */
  extensionFor(view: MarkdownView): Extension {
    return EditorView.domEventHandlers({
      contextmenu: (event, editorView) => {
        // Zellen von Tabellen und andere Eingabefelder im Editor haben ihren eigenen Text.
        const target = event.target;
        if (target instanceof Element && target.closest('textarea, input, select')) {
          this.pending = null;
          return false;
        }
        this.pending = {
          view,
          editorView,
          x: event.clientX,
          y: event.clientY,
          pos: editorView.posAtCoords({ x: event.clientX, y: event.clientY }, false),
          at: this.now(),
        };
        return false;
      },
    });
  }

  /**
   * Zeigt das Menü zu der Meldung des Main-Prozesses an der Stelle des Rechtsklicks. Ohne frischen
   * Rechtsklick in einem Editor tut es nichts: Die Meldung gilt dann einem anderen Feld.
   */
  async request(request: SpellContextMenuRequest): Promise<boolean> {
    const pending = this.pending;
    this.pending = null;
    if (!pending || this.now() - pending.at > PENDING_MS || !pending.editorView.dom.isConnected) {
      return false;
    }
    if (!request.editable) return false;
    const { showEditorMenu } = await import('./editor-menu-builder');
    this.open?.hide();
    this.open = showEditorMenu({
      pending,
      request,
      icons: this.options.icons,
      spell: this.spell,
      contributors: [...this.contributors],
    });
    return true;
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }
}
