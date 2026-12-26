import type { Keymap, WorkspaceLeaf as LeafRuntime, WorkspaceView } from '@mycel/api-v2';
import { loadComponentAsync } from '../api/component';
import { notifyWindowMigrated } from '../dom/dom-extensions';
import type { TFile } from '../vault/files';
import { saveNoteCardsIn } from './note-card-editor';
import { reloadTextFileView, TextFileView } from './text-file-view';
import { PLUGIN_UI_CLASS } from '../ui/plugin-ui';
import { FileView, View, type ViewStateResult } from './view';
import type { WorkspaceLeaf } from './workspace-leaf';

/** Erzeugt die View eines Plugins, wie `ViewCreator` in `obsidian.d.ts`. */
export type ViewCreator = (leaf: WorkspaceLeaf) => View;

/** Die Plugin-View hinter einer laufenden View von API v2. */
const pluginViews = new WeakMap<WorkspaceView, View>();
const hosts = new WeakMap<View, PluginViewHost>();

/** Plugins sind JavaScript: geschützte Methoden sind zur Laufzeit gewöhnliche Methoden. */
interface ViewLifecycle {
  onOpen(): Promise<void>;
  onClose(): Promise<void>;
}

/**
 * Stellt eine Plugin-View dem Workspace von API v2 als {@link WorkspaceView} vor (Bauplan 1,
 * Grundsatz 3): öffnen, Zustand, Titel und Schließen laufen über die Methoden der `View`, das
 * Aufräumen über `Component`.
 */
export class PluginViewHost implements WorkspaceView {
  readonly #view: View;
  readonly #leaf: LeafRuntime;
  readonly #keymap: Keymap;
  #detachScope: (() => void) | null = null;

  constructor(view: View, leaf: LeafRuntime, keymap: Keymap) {
    this.#view = view;
    this.#leaf = leaf;
    this.#keymap = keymap;
    pluginViews.set(this, view);
    hosts.set(view, this);
    view.containerEl.classList.add(PLUGIN_UI_CLASS);
  }

  get containerEl(): HTMLElement {
    return this.#view.containerEl;
  }

  getViewType(): string {
    return this.#view.getViewType();
  }

  getDisplayText(): string {
    return this.#view.getDisplayText();
  }

  getIcon(): string {
    return this.#view.getIcon() || 'file';
  }

  getState(): Record<string, unknown> {
    return this.#view.getState();
  }

  async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const result: ViewStateResult = { history: false };
    await this.#view.setState({ ...state }, result);
    this.refreshHeader();
  }

  /** Speichert, was eine `TextFileView` und die Karten in ihr noch offen haben. */
  async flush(): Promise<void> {
    await saveNoteCardsIn(this.#view.containerEl);
    if (this.#view instanceof TextFileView) await this.#view.save();
  }

  /** Der Tab hängt jetzt in einem anderen Fenster (Popout); `onWindowMigrated` erfährt davon. */
  onDocumentChange(document: Document): void {
    const win = document.defaultView;
    if (win) notifyWindowMigrated(this.#view.containerEl, win);
  }

  async open(): Promise<void> {
    const view = this.#view;
    view.containerEl.dataset['type'] = view.getViewType();
    await loadComponentAsync(view);
    this.#attachScope();
    if (view instanceof FileView) {
      view.registerEvent(
        view.app.vault.on('rename', (file: unknown) => {
          if (file !== view.file) return;
          void view.onRename(file as TFile);
          this.refreshHeader();
        }),
      );
    }
    if (view instanceof TextFileView) {
      view.registerEvent(
        view.app.vault.on('modify', (file: unknown) => {
          if (file !== view.file) return;
          reloadTextFileView(view, file as TFile).catch((error: unknown) =>
            console.error(`Neu laden von „${view.file?.path ?? '?'}“ fehlgeschlagen:`, error),
          );
        }),
      );
    }
    await (view as unknown as ViewLifecycle).onOpen();
    this.refreshHeader();
  }

  /**
   * Entlädt erst die Datei (eine `TextFileView` speichert dabei), dann die Komponente, zuletzt
   * läuft `onClose`. Die Reihenfolge der letzten beiden zeigen die Plugins selbst: Excalidraw löst
   * in `onClose` die Verbindung zum Plugin, die sein `onunload` noch braucht, und Enhancing Mindmap
   * rechnet in `onClose` damit, dass `onunload` schon aufgeräumt hat.
   */
  async close(): Promise<void> {
    const view = this.#view;
    try {
      if (view instanceof FileView && view.file) await view.onUnloadFile(view.file);
    } catch (error) {
      const path = view instanceof FileView ? view.file?.path : undefined;
      console.error(`Entladen von „${path ?? '?'}“ fehlgeschlagen:`, error);
    }
    this.#detachScope?.();
    view.unload();
    await (view as unknown as ViewLifecycle).onClose();
  }

  /** Schreibt den Titel in die Kopfzeile und lässt die Shell die Tab-Leiste neu zeichnen. */
  refreshHeader(): void {
    const titleEl = this.#view.containerEl.querySelector(
      ':scope > .view-header .view-header-title',
    );
    if (titleEl) titleEl.textContent = this.#view.getDisplayText();
    this.#leaf.updateHeader();
  }

  /** `View.scope` gilt, solange der Fokus in der View liegt. */
  #attachScope(): void {
    const el = this.#view.containerEl;
    let pushed: View['scope'] = null;
    const onFocusIn = () => {
      const scope = this.#view.scope;
      if (!scope || pushed === scope) return;
      if (pushed) this.#keymap.popScope(pushed);
      this.#keymap.pushScope(scope);
      pushed = scope;
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!pushed || el.contains(event.relatedTarget as Node | null)) return;
      this.#keymap.popScope(pushed);
      pushed = null;
    };
    el.addEventListener('focusin', onFocusIn);
    el.addEventListener('focusout', onFocusOut);
    this.#detachScope = () => {
      el.removeEventListener('focusin', onFocusIn);
      el.removeEventListener('focusout', onFocusOut);
      if (pushed) this.#keymap.popScope(pushed);
      pushed = null;
    };
  }
}

/** Die Plugin-View hinter einer View von API v2, falls es eine ist. */
export function pluginViewOf(view: WorkspaceView | null): View | null {
  return view ? (pluginViews.get(view) ?? null) : null;
}

/** Der Host einer Plugin-View, etwa für `updateHeader()`. */
export function hostOf(view: View): PluginViewHost | null {
  return hosts.get(view) ?? null;
}
