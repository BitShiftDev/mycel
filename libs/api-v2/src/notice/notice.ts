import { createMascot, type MascotPose } from '../mascot/mascot';

/** Anzeigedauer ohne Angabe, in Millisekunden. */
export const DEFAULT_NOTICE_DURATION = 5000;

export interface NoticeAction {
  /** Beschriftung des Knopfs, etwa „Rückgängig“. */
  readonly label: string;
  readonly run: () => void;
  /** Der Hinweis bleibt nach dem Klick stehen, etwa bei „Was ist neu“ neben „Herunterladen“. */
  readonly keepOpen?: boolean;
}

export interface NoticeOptions {
  /** Millisekunden bis zum Ausblenden; 0 hält den Hinweis bis zum Klick. */
  readonly duration?: number;
  /** Knopf im Hinweis; ein Klick führt ihn aus und blendet den Hinweis aus. */
  readonly action?: NoticeAction;
  /**
   * Zweiter, leiserer Knopf, wenn der Hinweis eine Frage ist („Nicht jetzt“). Ein Klick neben die
   * Knöpfe schließt ihn dann nicht, sonst bliebe die Frage aus Versehen unbeantwortet. Mit
   * `keepOpen` ist er keine Antwort, und der Klick daneben schließt wieder.
   */
  readonly secondaryAction?: NoticeAction;
  /**
   * Myko vor dem Text, klein und still (`docs/maskottchen/README.md`): `freude`, wenn etwas
   * geschafft ist, `schaut` für einen Hinweis auf Neues. Nur für Mycels eigene Hinweise; `Notice`
   * der Plugins bleibt ohne.
   */
  readonly mascot?: MascotPose;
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
 * die Maus darüber ist oder der Knopf den Fokus hat, damit man ihn sicher erreicht. Verschwindet
 * der Hinweis samt fokussiertem Knopf, geht der Fokus dorthin zurück, wo er vorher war; ein offener
 * Dialog bliebe sonst ohne Fokus, und Tippen ginge ins Leere.
 */
export function showNotice(
  document: Document,
  message: string | DocumentFragment,
  options: NoticeOptions = {},
): NoticeHandle {
  const containerEl = document.createElement('div');
  containerEl.className = 'notice';
  containerEl.setAttribute('role', 'status');
  if (options.mascot) {
    containerEl.append(createMascot(document, { pose: options.mascot, scale: 1, animate: false }));
  }
  const messageEl = document.createElement('div');
  messageEl.className = 'notice-message';
  messageEl.append(message);
  containerEl.append(messageEl);
  noticeContainer(document).append(containerEl);

  let timer: ReturnType<typeof setTimeout> | null = null;
  let previousFocus: EventTarget | null = null;
  const hide = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const stackEl = containerEl.parentElement;
    const hadFocus = containerEl.contains(document.activeElement);
    containerEl.remove();
    const previous = previousFocus as HTMLElement | null;
    previousFocus = null;
    if (hadFocus && previous?.isConnected) previous.focus({ preventScroll: true });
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

  const actionsEl = document.createElement('div');
  actionsEl.className = 'notice-actions';
  const addButton = ({ label, run, keepOpen }: NoticeAction, className: string) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!keepOpen) hide();
      run();
    });
    actionsEl.append(button);
  };
  const { action, secondaryAction } = options;
  if (secondaryAction) addButton(secondaryAction, 'notice-action mod-secondary');
  if (action) addButton(action, 'notice-action');
  if (action || secondaryAction) {
    containerEl.classList.add('mod-action');
    containerEl.append(actionsEl);
    containerEl.addEventListener('mouseenter', pause);
    containerEl.addEventListener('mouseleave', start);
    containerEl.addEventListener('focusin', (event) => {
      pause();
      // Von einem Knopf zum anderen: Gemerkt bleibt, was vor dem Hinweis den Fokus hatte.
      if (!containerEl.contains(event.relatedTarget as Node | null)) {
        previousFocus = event.relatedTarget;
      }
    });
    containerEl.addEventListener('focusout', start);
  }
  if (!secondaryAction || secondaryAction.keepOpen) containerEl.addEventListener('click', hide);
  start();
  return { containerEl, messageEl, hide };
}
