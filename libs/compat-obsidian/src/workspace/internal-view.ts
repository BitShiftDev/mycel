import { MarkdownView as MarkdownRuntime, type WorkspaceView } from '@mycel/api-v2';
import type { TFile } from '../vault/files';
import { MarkdownView } from './markdown-view';
import { View } from './view';
import type { WorkspaceLeaf } from './workspace-leaf';

const internalViews = new WeakMap<WorkspaceView, View>();

/**
 * Eine eigene View von Mycel (Dateibaum, Editor …), wie Plugins sie über `leaf.view` sehen:
 * Typ, Titel, Zustand und DOM, aber keine Lebenszyklus-Methoden, die ein Plugin auslösen könnte.
 * `file` steht bereit, weil viele Plugins `leaf.view.file` lesen, ohne den Typ zu prüfen.
 */
export class InternalView extends View {
  readonly #view: WorkspaceView;

  constructor(leaf: WorkspaceLeaf, view: WorkspaceView) {
    super(leaf);
    this.#view = view;
    this.containerEl = view.containerEl;
    this.navigation = typeof view.getState()['file'] === 'string';
  }

  get file(): TFile | null {
    const path = this.#view.getState()['file'];
    return typeof path === 'string' ? this.app.vault.getFileByPath(path) : null;
  }

  getViewType(): string {
    return this.#view.getViewType();
  }

  getDisplayText(): string {
    return this.#view.getDisplayText();
  }

  override getIcon(): string {
    return this.#view.getIcon();
  }

  override getState(): Record<string, unknown> {
    return this.#view.getState();
  }
}

/**
 * Je View von API v2 immer dieselbe Hülle, damit Vergleiche mit `===` halten. Der Editor bekommt
 * eine {@link MarkdownView}, alle anderen eigenen Views ein {@link InternalView}.
 */
export function internalViewOf(leaf: WorkspaceLeaf, view: WorkspaceView): View {
  let wrapper = internalViews.get(view);
  if (!wrapper) {
    wrapper =
      view instanceof MarkdownRuntime ? new MarkdownView(leaf, view) : new InternalView(leaf, view);
    internalViews.set(view, wrapper);
  }
  return wrapper;
}

/** Die Hülle zum Editor aus API v2; `leaf` ist die Hülle seines Tabs. */
export function markdownViewOf(leaf: WorkspaceLeaf, view: MarkdownRuntime): MarkdownView {
  return internalViewOf(leaf, view) as MarkdownView;
}
