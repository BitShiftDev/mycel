import type { WorkspaceView } from '@mycel/api-v2';
import type { TFile } from '../vault/files';
import { View } from './view';
import type { WorkspaceLeaf } from './workspace-leaf';

const internalViews = new WeakMap<WorkspaceView, InternalView>();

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

/** Je View von API v2 immer dieselbe Hülle, damit Vergleiche mit `===` halten. */
export function internalViewOf(leaf: WorkspaceLeaf, view: WorkspaceView): InternalView {
  let wrapper = internalViews.get(view);
  if (!wrapper) {
    wrapper = new InternalView(leaf, view);
    internalViews.set(view, wrapper);
  }
  return wrapper;
}
