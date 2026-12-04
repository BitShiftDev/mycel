/** Anzeigedauer ohne Angabe, in Millisekunden. */
export const DEFAULT_NOTICE_DURATION = 5000;

export interface NoticeAction {
  /** Beschriftung des Knopfs, etwa „Rückgängig“. */
  readonly label: string;
  readonly run: () => void;
}

export interface NoticeOptions {
  /** Millisekunden bis zum Ausblenden; 0 hält den Hinweis bis zum Klick. */
  readonly duration?: number;
  /** Knopf im Hinweis; ein Klick führt ihn aus und blendet den Hinweis aus. */
  readonly action?: NoticeAction;
}

export interface NoticeHandle {
  readonly containerEl: HTMLElement;
  readonly messageEl: HTMLElement;
  hide(): void;
}

/** Stapel der Hinweise am Fensterrand; derselbe, den die Kompatibilitätsschicht für `Notice` nutzt. */
export function noticeContainer(document: Document): HTMLElement {
  const existing = document.body.querySelector<HTMLElement>(':scope > .notice-container');
  if (existing) return existing;
  const stackEl = document.createElement('div');
  stackEl.className = 'notice-container';
  document.body.append(stackEl);
  return stackEl;
}

/**
 * Kurzer Hinweis am Fensterrand (`.notice`), reines DOM. Mit `action` bekommt er einen Knopf,
 * etwa „Rückgängig“: Harmlose Aktionen laufen sofort und bieten Rückgängig an, statt vorher zu
 * fragen (Leitlinie „Rückgängig statt Rückfrage“). Mit Knopf bleibt der Hinweis stehen, solange
 * die Maus darüber ist oder der Knopf den Fokus hat, damit man ihn sicher erreicht.
 */
export function showNotice(
  document: Document,
  message: string | DocumentFragment,
  options: NoticeOptions = {},
): NoticeHandle {
  const containerEl = document.createElement('div');
  containerEl.className = 'notice';
  containerEl.setAttribute('role', 'status');
  const messageEl = document.createElement('div');
  messageEl.className = 'notice-message';
  messageEl.append(message);
  containerEl.append(messageEl);
  noticeContainer(document).append(containerEl);

  let timer: ReturnType<typeof setTimeout> | null = null;
  const hide = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const stackEl = containerEl.parentElement;
    containerEl.remove();
    if (stackEl && stackEl.childElementCount === 0) stackEl.remove();
  };
  const duration = options.duration ?? DEFAULT_NOTICE_DURATION;
  const start = () => {
    if (duration > 0 && containerEl.isConnected) timer = setTimeout(hide, duration);
  };
  const pause = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const action = options.action;
  if (action) {
    containerEl.classList.add('mod-action');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'notice-action';
    button.textContent = action.label;
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      hide();
      action.run();
    });
    containerEl.append(button);
    containerEl.addEventListener('mouseenter', pause);
    containerEl.addEventListener('mouseleave', start);
    containerEl.addEventListener('focusin', pause);
    containerEl.addEventListener('focusout', start);
  }
  containerEl.addEventListener('click', hide);
  start();
  return { containerEl, messageEl, hide };
}
