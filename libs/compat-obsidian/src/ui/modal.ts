import { ModalFrame, type Scope } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { workbenchOf } from '../api/app-context';
import type { App } from '../api/app';
import { createChild, setContent } from '../dom/create-element';
import { PLUGIN_UI_CLASS } from './plugin-ui';

/** Rahmen und Zustand je Modal; außerhalb der Instanz, siehe `Component`. */
const modalState = new WeakMap<Modal, { frame: ModalFrame; closeCallback?: () => unknown }>();

/**
 * Dialog als reines DOM mit den Strukturklassen `modal-container`, `modal-bg`, `modal`,
 * `modal-close-button`, `modal-title` und `modal-content`, weil Plugins `contentEl` direkt
 * befüllen und Themes diese Klassen stylen (Bauplan 4.1, Tabelle; Bauplan 6.3).
 *
 * Rahmen, Escape und Fokus kommen aus {@link ModalFrame} in API v2. `scope` ist der Bereich des
 * Dialogs: Plugins melden dort eigene Tasten an, etwa Strg+Eingabe zum Bestätigen.
 */
export class Modal {
  app: App;
  scope: Scope;
  containerEl: HTMLElement;
  modalEl: HTMLElement;
  titleEl: HTMLElement;
  contentEl: HTMLElement;
  shouldRestoreSelection = true;

  constructor(app: App) {
    this.app = app;
    const workbench = workbenchOf(app);
    const frame = new ModalFrame({
      document: workbench.document,
      keymap: workbench.keymap,
      onCloseRequest: () => this.close(),
    });
    this.scope = frame.scope;
    this.containerEl = frame.containerEl;
    this.modalEl = frame.modalEl;
    this.modalEl.classList.add(PLUGIN_UI_CLASS);
    const closeButtonEl = createChild(this.modalEl, 'div', {
      cls: 'modal-close-button',
      attr: { role: 'button', 'aria-label': t('common.close') },
    });
    const headerEl = createChild(this.modalEl, 'div', 'modal-header');
    this.titleEl = createChild(headerEl, 'div', 'modal-title');
    this.contentEl = createChild(this.modalEl, 'div', 'modal-content');
    closeButtonEl.addEventListener('click', () => this.close());

    modalState.set(this, { frame });
  }

  open(): void {
    const state = modalState.get(this);
    if (!state || state.frame.isOpen) return;
    state.frame.open();
    // Synchron, weil Plugins direkt nach `open()` auf Elemente aus `onOpen()` zugreifen.
    const result = this.onOpen();
    if (result instanceof Promise) {
      result.catch((error: unknown) => console.error('Fehler in Modal.onOpen():', error));
    }
  }

  close(): void {
    const state = modalState.get(this);
    if (!state?.frame.isOpen) return;
    state.frame.close(this.shouldRestoreSelection);
    try {
      this.onClose();
    } finally {
      state.closeCallback?.();
    }
  }

  onHistoryBack(): void {
    this.close();
  }

  onOpen(): Promise<void> | void {}

  onClose(): void {}

  setTitle(title: string): this {
    this.titleEl.textContent = title;
    return this;
  }

  setContent(content: string | DocumentFragment): this {
    setContent(this.contentEl, content);
    return this;
  }

  /** Inoffiziell (Stufe 3): ob der Hintergrund abgedunkelt ist; Excalidraw lässt die Zeichnung hell. */
  setDimBackground(dim: boolean): this {
    this.containerEl.classList.toggle('mod-dim', dim);
    return this;
  }

  setCloseCallback(callback: () => unknown): this {
    const state = modalState.get(this);
    if (state) state.closeCallback = callback;
    return this;
  }
}

/** Ob ein Modal gerade offen ist; nicht Teil der Plugin-API. */
export function isModalOpen(modal: Modal): boolean {
  return modalState.get(modal)?.frame.isOpen ?? false;
}
