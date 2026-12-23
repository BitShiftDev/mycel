import type { Extension } from '@codemirror/state';
import { ViewPlugin, type EditorView } from '@codemirror/view';
import { clickableTokenAt } from '@mycel/markdown';
import { Keymap } from '../keymap/keymap';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';

export interface LinkClickOptions {
  readonly renderer: MarkdownRenderService;
  readonly sourcePath: () => string;
  /** Gefragt bei jedem Klick, damit ein Wechsel der Oberfläche sofort gilt. */
  readonly enabled: () => boolean;
}

/** Interner Link als Text im Editor. Einbettungen öffnen nicht, sie zeigen ihren Inhalt. */
const EDITOR_LINK = '.cm-hmd-internal-link:not(.cm-hmd-embed)';
/** Interner Link in einer Tabelle, die als Widget dasteht. */
const TABLE_LINK = '.cm-table-widget a.internal-link';

/** Klammern um das Ziel: `[[Ziel]]`. */
const BRACKETS = 2;

interface EditorLink {
  readonly text: string;
  readonly from: number;
  readonly to: number;
}

function linkAt(view: EditorView, element: Element): EditorLink | null {
  const token = clickableTokenAt(view.state, view.posAtDOM(element));
  return token?.type === 'internal-link' ? token : null;
}

/** Ob gerade an diesem Link geschrieben wird: Dann steht sein Quelltext da. */
function isBeingEdited(view: EditorView, link: EditorLink): boolean {
  return (
    view.hasFocus &&
    view.state.selection.ranges.some(
      (range) => range.from <= link.to + BRACKETS && range.to >= link.from - BRACKETS,
    )
  );
}

/**
 * Interne Links in der Live Preview öffnen mit einem Klick, auch in Tabellen. Steht der Cursor
 * schon im Link, setzt ein Klick ihn wie gewohnt um; mit Zusatztaste öffnet der Link auch dann.
 * Ist das aus, bearbeitet ein Klick in der Tabelle die Zelle, und nur die Zusatztaste öffnet.
 *
 * Die Klicks werden vor dem Editor abgefangen (`capture`): Sonst setzte schon das Drücken der
 * Maustaste den Cursor in den Link, dessen Quelltext erschiene, und der Text spränge unter dem
 * Zeiger weg. Ereignisse aus Widgets gibt der Editor außerdem nicht weiter.
 */
export function linkClicks(options: LinkClickOptions): Extension {
  return ViewPlugin.define((view) => {
    const { renderer } = options;
    let pressed: string | null = null;

    const targetOf = (event: MouseEvent): string | null => {
      const target = event.target as Element | null;
      if (!renderer.linkOpener || !target?.closest) return null;
      const inTable = target.closest<HTMLElement>(TABLE_LINK);
      if (!options.enabled() && !(inTable && Keymap.isModEvent(event))) return null;
      if (inTable) return inTable.dataset['href'] ?? inTable.getAttribute('href');
      const element = target.closest(EDITOR_LINK);
      const link = element && linkAt(view, element);
      if (!link || (!Keymap.isModEvent(event) && isBeingEdited(view, link))) return null;
      return link.text;
    };

    const onMouseDown = (event: MouseEvent) => {
      pressed = event.button <= 1 && !event.shiftKey ? targetOf(event) : null;
      if (pressed === null) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onClick = (event: MouseEvent) => {
      const linktext = pressed;
      pressed = null;
      if (linktext === null || event.button > 1 || targetOf(event) !== linktext) return;
      event.preventDefault();
      event.stopPropagation();
      renderer.openLink(linktext, options.sourcePath(), Keymap.isModEvent(event));
    };

    view.dom.addEventListener('mousedown', onMouseDown, true);
    view.dom.addEventListener('click', onClick, true);
    view.dom.addEventListener('auxclick', onClick, true);
    return {
      destroy: () => {
        view.dom.removeEventListener('mousedown', onMouseDown, true);
        view.dom.removeEventListener('click', onClick, true);
        view.dom.removeEventListener('auxclick', onClick, true);
      },
    };
  });
}
