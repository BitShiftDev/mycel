import { countNote, countText, type TextCounts } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { wordCountLabel } from './word-count-label';

/**
 * Wortzähler als internes Plugin (Bauplan 5, P4: word-count): Wörter und Zeichen der Notiz im
 * aktiven Editor in der Statusleiste, bei einer Auswahl die der Auswahl. Reines DOM mit der
 * Klasse `plugin-word-count`, die Themes kennen; ohne Notiz verschwindet der Eintrag.
 */
export const wordCountPlugin: CorePlugin = {
  id: 'word-count',
  load({ workbench, disposables }) {
    const active = workbench.activeEditor;
    const el = workbench.document.createElement('div');
    el.className = 'status-bar-item plugin-word-count';
    el.setAttribute('role', 'status');
    el.hidden = true;
    disposables.add(workbench.addStatusBarItem(el));

    // Die ganze Notiz nur nach Textänderungen zählen, nicht bei jeder Cursorbewegung.
    let noteCounts: TextCounts | null = null;
    const update = (textChanged: boolean) => {
      if (!active.view) {
        noteCounts = null;
        el.hidden = true;
        return;
      }
      if (textChanged || !noteCounts) noteCounts = countNote(active.text());
      const selection = active.selections().length > 0 ? countText(active.selectedText()) : null;
      const label = wordCountLabel(noteCounts, selection);
      el.textContent = label.text;
      el.title = label.detail;
      el.setAttribute('aria-label', label.detail);
      el.hidden = false;
    };
    disposables.add(active.on((event) => update(event.type !== 'selection')));
    update(true);
  },
};
