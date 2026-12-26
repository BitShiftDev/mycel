import type { EditorState } from '@codemirror/state';
import { EditorView, WidgetType } from '@codemirror/view';
import type { HoverParent } from '../hover/hover-links';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import type { RenderChild } from '../markdown/post-processors';

/** Was ein gerenderter Block im Editor von der View braucht. */
export interface RenderedBlockContext {
  readonly renderer: MarkdownRenderService;
  /** Pfad der Notiz im Editor; Links im Block gelten relativ dazu. */
  readonly sourcePath: () => string;
  /** Besitzer der Seitenvorschau von Links im Block. */
  readonly hoverParent: HoverParent;
}

/** Kinder, die Post-Processor an einen gerenderten Block hängen; sie gehen mit seinem DOM. */
const childrenOf = new WeakMap<HTMLElement, RenderChild[]>();

/**
 * Markdown aus dem Editor, gerendert mit demselben Dienst wie die Leseansicht, damit Icons,
 * Links, Einbettungen und Post-Processor von Plugins gleich aussehen (Callouts, Einbettungen).
 */
export class RenderedBlockWidget extends WidgetType {
  /**
   * @param className Klassen des Blocks neben `cm-embed-block markdown-rendered`.
   * @param generation Zähler der View; ein neuer Wert rendert den Block neu, etwa wenn ein
   *   eingebettetes Bild erst nach dem Öffnen der Notiz in den Vault kommt.
   * @param onMouseDown Klick in den Block; ohne ihn bleibt das Ereignis beim Block.
   */
  constructor(
    readonly source: string,
    readonly sourcePath: string,
    private readonly context: RenderedBlockContext,
    readonly className: string,
    readonly generation = 0,
    private readonly onMouseDown?: (event: MouseEvent, view: EditorView, dom: HTMLElement) => void,
  ) {
    super();
  }

  override eq(other: RenderedBlockWidget): boolean {
    return (
      other.source === this.source &&
      other.sourcePath === this.sourcePath &&
      other.className === this.className &&
      other.generation === this.generation
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = view.dom.ownerDocument.createElement('div');
    // `markdown-rendered`, damit der Inhalt aussieht wie in der Leseansicht.
    wrapper.className = `cm-embed-block ${this.className} markdown-rendered`;
    const children: RenderChild[] = [];
    childrenOf.set(wrapper, children);
    const owner = {
      addChild(child: RenderChild) {
        children.push(child);
        child.load();
      },
    };
    void this.context.renderer
      .render(this.source, wrapper, this.sourcePath, owner, {
        hoverParent: this.context.hoverParent,
        origin: () => originOf(view, wrapper, this.source),
      })
      .catch((error: unknown) => console.error('Block nicht darstellbar:', error))
      // Die Höhe steht erst nach dem Rendern fest; ohne neue Messung stimmen Klickpositionen
      // unterhalb des Blocks nicht.
      .finally(() => view.requestMeasure());
    // Bilder, Audio und Video bekommen ihre Höhe erst nach dem Laden. `load` steigt nicht auf,
    // deshalb in der Capture-Phase.
    wrapper.addEventListener('load', () => view.requestMeasure(), true);
    const onMouseDown = this.onMouseDown;
    if (onMouseDown) {
      wrapper.addEventListener('mousedown', (event) => onMouseDown(event, view, wrapper));
    }
    return wrapper;
  }

  override destroy(dom: HTMLElement): void {
    for (const child of (childrenOf.get(dom) ?? []).splice(0).reverse()) {
      try {
        child.unload();
      } catch (error) {
        console.error('Entladen im Block fehlgeschlagen:', error);
      }
    }
  }
}

/**
 * Die Notiz im Editor und die Zeile, in der der Block gerade beginnt. Erst auf Nachfrage bestimmt:
 * Bei Änderungen weiter oben bleibt das DOM des Blocks stehen, seine Zeile nicht. Steht der
 * Quelltext nicht an dieser Stelle, gibt es keine Antwort statt einer falschen.
 */
function originOf(
  view: EditorView,
  wrapper: HTMLElement,
  source: string,
): { text: string; line: number } | null {
  if (!view.contentDOM.contains(wrapper)) return null;
  const { doc } = view.state;
  const pos = view.posAtDOM(wrapper);
  // Beim Bearbeiten steht eine Einbettung unter ihrem Quelltext statt an seiner Stelle.
  for (const from of [pos, pos - source.length]) {
    if (from < 0 || doc.sliceString(from, from + source.length) !== source) continue;
    return { text: doc.toString(), line: doc.lineAt(from).number - 1 };
  }
  return null;
}

export function touchesSelection(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}
