import { currentWorkbench } from '../api/app-context';
import { createChild, createElement, setContent } from '../dom/create-element';

/** Anzeigedauer ohne Angabe, in Millisekunden. */
const DEFAULT_DURATION = 5000;

/**
 * Kurzer Hinweis am Fensterrand, als reines DOM in `.notice-container` (Bauplan 4.1, Tabelle).
 * `duration` 0 hält den Hinweis bis zum Klick oder `hide()`.
 */
export class Notice {
  /** @deprecated Laut API: `messageEl` verwenden. Zeigt auf dasselbe Element. */
  noticeEl: HTMLElement;
  containerEl: HTMLElement;
  messageEl: HTMLElement;

  constructor(message: string | DocumentFragment, duration?: number) {
    const { document } = currentWorkbench();
    const stackEl =
      document.body.querySelector<HTMLElement>(':scope > .notice-container') ??
      createElement(document, 'div', { cls: 'notice-container', parent: document.body });

    this.containerEl = createChild(stackEl, 'div', { cls: 'notice', attr: { role: 'status' } });
    this.messageEl = createChild(this.containerEl, 'div', 'notice-message');
    this.noticeEl = this.messageEl;
    setContent(this.messageEl, message);

    this.containerEl.addEventListener('click', () => this.hide());
    const timeout = duration ?? DEFAULT_DURATION;
    if (timeout > 0) setTimeout(() => this.hide(), timeout);
  }

  setMessage(message: string | DocumentFragment): this {
    setContent(this.messageEl, message);
    return this;
  }

  hide(): void {
    const stackEl = this.containerEl.parentElement;
    this.containerEl.remove();
    if (stackEl && stackEl.childElementCount === 0) stackEl.remove();
  }
}
