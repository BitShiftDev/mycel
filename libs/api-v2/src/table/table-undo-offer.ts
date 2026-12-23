import { undo } from '@codemirror/commands';
import type { EditorView, ViewUpdate } from '@codemirror/view';
import { ViewPlugin } from '@codemirror/view';
import { t } from '@mycel/i18n';
import { showNotice, type NoticeHandle } from '../notice/notice';

/** Etwas länger als üblich: Wer zurücknehmen will, muss das Ergebnis erst ansehen. */
const UNDO_DURATION_MS = 12_000;

/**
 * Hinweis mit „Rückgängig“ nach dem Löschen in einer Tabelle, wie im Dateibaum, und nach dem
 * Einfügen als Tabelle. Er gehört zum
 * Editor statt zur Tabelle, weil auch eine ganze Tabelle gelöscht wird. Ändert sich der Text danach
 * noch einmal, verschwindet er: Sein Knopf nähme sonst die neuere Änderung zurück.
 */
export const tableUndoOffer = ViewPlugin.fromClass(
  class {
    private notice: NoticeHandle | null = null;

    constructor(private readonly view: EditorView) {}

    /** @param label Was der Knopf statt „Rückgängig“ sagt, wenn das genauer ist. */
    show(message: string, label = t('common.undo')): void {
      this.close();
      this.notice = showNotice(this.view.dom.ownerDocument, message, {
        duration: UNDO_DURATION_MS,
        action: { label, run: () => void undo(this.view) },
      });
    }

    update(update: ViewUpdate): void {
      if (update.docChanged) this.close();
    }

    destroy(): void {
      this.close();
    }

    private close(): void {
      this.notice?.hide();
      this.notice = null;
    }
  },
);
