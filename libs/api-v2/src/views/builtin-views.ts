import { t } from '@mycel/i18n';
import { EMPTY_VIEW_TYPE } from '@mycel/core';
import type { Disposable } from '../lifecycle/disposable';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import { BaseView } from './view';

/**
 * Füllt einen leeren Tab (`.view-content` der {@link EmptyView}) und gibt frei, was es dabei
 * anmeldet. Mycels eigener Inhalt kommt aus einem internen Plugin, weil der Workspace weder
 * Befehle noch den Vault kennt (`Workspace.setEmptyViewContent`).
 */
export type EmptyViewContent = (contentEl: HTMLElement, leaf: WorkspaceLeaf) => Disposable | void;

/** Inhalt eines neuen, leeren Tabs; ohne {@link EmptyViewContent} nur ein Satz. */
export class EmptyView extends BaseView {
  private filled: Disposable | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly content: () => EmptyViewContent | null = () => null,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return EMPTY_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('tabs.newTab');
  }

  /** Zeichnet den Inhalt neu, etwa wenn sich {@link EmptyViewContent} geändert hat. */
  render(): void {
    this.filled?.dispose();
    this.filled = null;
    this.contentEl.replaceChildren();
    const fill = this.content();
    if (fill) {
      this.filled = fill(this.contentEl, this.leaf) ?? null;
      return;
    }
    const messageEl = this.contentEl.ownerDocument.createElement('div');
    messageEl.className = 'empty-state';
    messageEl.textContent = t('tabs.noFile');
    this.contentEl.append(messageEl);
  }

  protected override async onOpen(): Promise<void> {
    this.render();
  }

  protected override async onClose(): Promise<void> {
    this.filled?.dispose();
    this.filled = null;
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
    return t('tabs.viewMissing');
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
    messageEl.textContent = t('tabs.viewMissingNamed', { type: this.type });
    this.contentEl.append(messageEl);
  }
}
