import type { WorkspaceView } from '@mycel/api-v2';
import type { TFile } from '../vault/files';
import { View } from './view';
import type { WorkspaceLeaf } from './workspace-leaf';

/** Die Hülle je View von API v2; siehe `internalViewOf`. */
export const internalViews = new WeakMap<WorkspaceView, View>();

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

  /** Der Bereich unter der Kopfzeile, `.view-content`; ohne eigenen Bereich die ganze View. */
  get contentEl(): HTMLElement {
    return this.containerEl.querySelector<HTMLElement>('.view-content') ?? this.containerEl;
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
