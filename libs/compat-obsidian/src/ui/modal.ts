import { workbenchOf, type App } from '../api/app';
import { createChild, createElement, setContent } from '../dom/create-element';

/** Offene Modals und ihr Zustand; außerhalb der Instanz, siehe `Component`. */
const modalState = new WeakMap<
  Modal,
  { isOpen: boolean; onKeydown: (evt: KeyboardEvent) => void; closeCallback?: () => unknown }
>();

/**
 * Dialog als reines DOM mit den Strukturklassen `modal-container`, `modal-bg`, `modal`,
 * `modal-close-button`, `modal-title` und `modal-content`, weil Plugins `contentEl` direkt
 * befüllen und Themes diese Klassen stylen (Bauplan 4.1, Tabelle; Bauplan 6.3).
 */
export class Modal {
  app: App;
  containerEl: HTMLElement;
  modalEl: HTMLElement;
  titleEl: HTMLElement;
  contentEl: HTMLElement;
  shouldRestoreSelection = true;

  constructor(app: App) {
    this.app = app;
    const document = workbenchOf(app).document;

    this.containerEl = createElement(document, 'div', 'modal-container mod-dim');
    const backgroundEl = createChild(this.containerEl, 'div', 'modal-bg');
    this.modalEl = createChild(this.containerEl, 'div', {
      cls: 'modal',
      attr: { role: 'dialog', 'aria-modal': 'true', tabindex: -1 },
    });
    const closeButtonEl = createChild(this.modalEl, 'div', {
      cls: 'modal-close-button',
      attr: { role: 'button', 'aria-label': 'Schließen' },
    });
    const headerEl = createChild(this.modalEl, 'div', 'modal-header');
    this.titleEl = createChild(headerEl, 'div', 'modal-title');
    this.contentEl = createChild(this.modalEl, 'div', 'modal-content');

    backgroundEl.addEventListener('click', () => this.close());
    closeButtonEl.addEventListener('click', () => this.close());

    modalState.set(this, {
      isOpen: false,
      onKeydown: (evt) => {
        if (evt.key === 'Escape' && !evt.defaultPrevented) {
          evt.preventDefault();
          this.close();
        }
      },
    });
  }

  open(): void {
    const state = modalState.get(this);
    if (!state || state.isOpen) return;
    state.isOpen = true;

    const document = workbenchOf(this.app).document;
    document.body.append(this.containerEl);
    document.addEventListener('keydown', state.onKeydown);
    this.modalEl.focus();
    // Synchron, weil Plugins direkt nach `open()` auf Elemente aus `onOpen()` zugreifen.
    const result = this.onOpen();
    if (result instanceof Promise) {
      result.catch((error: unknown) => console.error('Fehler in Modal.onOpen():', error));
    }
  }

  close(): void {
    const state = modalState.get(this);
    if (!state?.isOpen) return;
    state.isOpen = false;

    workbenchOf(this.app).document.removeEventListener('keydown', state.onKeydown);
    this.containerEl.remove();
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

  setCloseCallback(callback: () => unknown): this {
    const state = modalState.get(this);
    if (state) state.closeCallback = callback;
    return this;
  }
}
