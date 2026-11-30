import { EMPTY_VIEW_TYPE } from '@mycel/core';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import { BaseView } from './view';

/** Inhalt eines neuen, leeren Tabs. */
export class EmptyView extends BaseView {
  getViewType(): string {
    return EMPTY_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Neuer Tab';
  }

  protected override async onOpen(): Promise<void> {
    const messageEl = this.contentEl.ownerDocument.createElement('div');
    messageEl.className = 'empty-state';
    messageEl.textContent = 'Keine Datei geöffnet.';
    this.contentEl.append(messageEl);
  }
}

/**
 * Platzhalter für einen View-Typ, den gerade niemand registriert hat, etwa weil das Plugin
 * deaktiviert ist. Bewahrt den gespeicherten Zustand, damit die View zurückkehrt, sobald sich ihr
 * Typ wieder anmeldet.
 */
export class MissingView extends BaseView {
  private state: Readonly<Record<string, unknown>> = {};

  constructor(
    leaf: WorkspaceLeaf,
    private readonly type: string,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return this.type;
  }

  getDisplayText(): string {
    return 'Ansicht nicht verfügbar';
  }

  override getState(): Record<string, unknown> {
    return { ...this.state };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    this.state = state;
  }

  protected override async onOpen(): Promise<void> {
    const messageEl = this.contentEl.ownerDocument.createElement('div');
    messageEl.className = 'empty-state';
    messageEl.textContent = `Die Ansicht „${this.type}“ ist nicht verfügbar.`;
    this.contentEl.append(messageEl);
  }
}
