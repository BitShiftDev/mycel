import { showNotice, type MarkdownView, type NoticeHandle } from '@mycel/api-v2';
import { describeError, type VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';

/** Wie lange der Hinweis steht; länger als üblich, weil ungespeicherter Text auf dem Spiel steht. */
export const SAVE_ERROR_NOTICE_MS = 15_000;

/**
 * Meldet gescheitertes Speichern im Fenster des Editors, mit „Erneut versuchen“ (Leitlinie
 * „Fehler in Klartext mit nächstem Schritt“). Vorher stand der Fehler nur in der Konsole, und der
 * Text galt für den Nutzer als gesichert. Je Datei steht höchstens ein Hinweis: Der Editor
 * versucht es nach jeder Eingabe erneut und soll nicht bei jedem Versuch einen neuen zeigen.
 */
export function saveErrorNotices(): (error: unknown, file: VaultFile, view: MarkdownView) => void {
  const visible = new Map<string, NoticeHandle>();
  return (error, file, view) => {
    console.error(`Speichern von „${file.path}“ fehlgeschlagen:`, error);
    if (visible.get(file.path)?.containerEl.isConnected) return;
    const notice = showNotice(
      view.contentEl.ownerDocument,
      t('session.notSaved', { name: file.basename, reason: describeError(error) }),
      {
        duration: SAVE_ERROR_NOTICE_MS,
        action: { label: t('common.retry'), run: () => void view.save() },
      },
    );
    visible.set(file.path, notice);
  };
}
