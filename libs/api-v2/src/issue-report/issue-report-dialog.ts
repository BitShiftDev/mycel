import { t } from '@mycel/i18n';
import { describeError, ISSUE_KINDS, issueKindLabel, issueUrl, type IssueKind } from '@mycel/core';
import type { Keymap } from '../keymap/keymap';
import { ModalFrame } from '../modal/modal-frame';

export interface IssueReportDialogOptions {
  readonly document: Document;
  readonly keymap: Keymap;
  readonly kind: IssueKind;
  /** Der Bericht für diese Art; neu gerufen, wenn man die Art wechselt. */
  readonly build: (kind: IssueKind) => string;
  /** Legt den Text in die Zwischenablage. */
  readonly copy: (text: string) => Promise<void>;
  /** Öffnet die Seite im Browser des Systems. */
  readonly openUrl: (url: string) => void;
  /** Nach dem Schließen, gleich auf welchem Weg. */
  readonly onClose?: () => void;
}

/** Griff auf einen offenen Dialog, etwa für Tests oder zum Schließen beim Vault-Wechsel. */
export interface IssueReportDialog {
  readonly modalEl: HTMLElement;
  close(): void;
}

function element<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/**
 * Dialog „Fehler melden“ als reines DOM (Bauplan 9.2, Zeile 5). Er zeigt den Bericht, bevor er die
 * App verlässt, und lässt ihn bearbeiten; „Kopieren und GitHub öffnen“ legt ihn in die
 * Zwischenablage und öffnet das passende Formular. Mycel sendet nichts selbst, deshalb gibt es
 * kein Konto und keinen Server, und die Adresse enthält keine Daten.
 */
export function openIssueReportDialog(options: IssueReportDialogOptions): IssueReportDialog {
  const { document } = options;
  const closeDialog = () => {
    if (!frame.isOpen) return;
    frame.close();
    options.onClose?.();
  };
  const frame = new ModalFrame({
    document,
    keymap: options.keymap,
    onCloseRequest: closeDialog,
    className: 'modal mycel-issue-report',
  });
  frame.modalEl.setAttribute('aria-labelledby', 'mycel-issue-report-title');

  const title = element(document, 'div', 'modal-title', t('issueReport.title'));
  title.id = 'mycel-issue-report-title';
  const content = element(document, 'div', 'modal-content');
  content.append(element(document, 'p', 'mycel-issue-report-intro', t('issueReport.intro')));

  const kindRow = element(document, 'label', 'mycel-issue-report-kind');
  kindRow.append(element(document, 'span', '', t('issueReport.kind')));
  const kindSelect = element(document, 'select', 'dropdown');
  for (const info of ISSUE_KINDS) {
    const option = element(document, 'option', '', issueKindLabel(info.kind));
    option.value = info.kind;
    kindSelect.append(option);
  }
  kindSelect.value = options.kind;
  kindRow.append(kindSelect);

  const textArea = element(document, 'textarea', 'mycel-issue-report-text');
  textArea.spellcheck = false;
  textArea.rows = 14;
  textArea.setAttribute('aria-label', t('issueReport.report'));
  let generated = options.build(options.kind);
  textArea.value = generated;

  const status = element(document, 'p', 'mycel-issue-report-status');
  status.setAttribute('role', 'status');

  kindSelect.addEventListener('change', () => {
    const kind = kindSelect.value as IssueKind;
    // Eigene Ergänzungen bleiben; nur ein unveränderter Bericht passt sich der Art an.
    if (textArea.value === generated) {
      generated = options.build(kind);
      textArea.value = generated;
    }
  });
  content.append(kindRow, textArea, status);

  const copy = async (thenOpen: boolean) => {
    try {
      await options.copy(textArea.value);
    } catch (error) {
      console.error('Bericht ließ sich nicht kopieren:', error);
      status.classList.add('mod-warning');
      status.textContent = t('issueReport.copyFailed', { reason: describeError(error) });
      textArea.select();
      return;
    }
    status.classList.remove('mod-warning');
    if (thenOpen) {
      options.openUrl(issueUrl(kindSelect.value as IssueKind));
      status.textContent = t('issueReport.copiedAndOpened');
    } else {
      status.textContent = t('issueReport.copied');
    }
  };

  const buttons = element(document, 'div', 'modal-button-container');
  const open = element(document, 'button', 'mod-cta', t('issueReport.copyAndOpen'));
  open.type = 'button';
  open.addEventListener('click', () => void copy(true));
  const copyOnly = element(document, 'button', '', t('issueReport.copyOnly'));
  copyOnly.type = 'button';
  copyOnly.addEventListener('click', () => void copy(false));
  const close = element(document, 'button', '', t('common.close'));
  close.type = 'button';
  close.addEventListener('click', closeDialog);
  buttons.append(open, copyOnly, close);

  frame.modalEl.append(title, content, buttons);
  frame.open();
  open.focus();
  return { modalEl: frame.modalEl, close: closeDialog };
}
