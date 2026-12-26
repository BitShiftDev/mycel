import { MarkdownDocument, type MarkdownSection } from '@mycel/markdown';
import type { HoverParent } from '../hover/hover-links';
import { createDocId, type MarkdownRenderService } from './markdown-render-service';
import type { RenderChild, SectionInfo } from './post-processors';

export interface MarkdownPreviewOptions {
  readonly document: Document;
  /** Aufgabe angeklickt; `line` ist die Zeile in der Notiz, ab 0. */
  readonly onToggleTask?: (line: number) => void;
  /** Besitzer der Popover der Seitenvorschau, meist die View; ohne ihn kein Hover. */
  readonly hoverParent?: HoverParent;
}

interface RenderedSection {
  section: MarkdownSection;
  readonly el: HTMLElement;
  readonly children: RenderChild[];
}

/**
 * Leseansicht einer Notiz (Bauplan 5, P2): `.markdown-reading-view` mit
 * `.markdown-preview-view.markdown-rendered` und `.markdown-preview-sizer` darin, wie Themes und
 * Plugins sie kennen (Bauplan 6.3). Reines DOM, Angular rendert nicht hinein.
 *
 * Jeder Abschnitt ist ein eigenes `div`. Bei Änderungen bleiben Abschnitte mit gleichem Schlüssel
 * samt dem, was Post-Processor hineingehängt haben; nur neue werden gerendert und laufen durch die
 * Kette. Kinder entfernter Abschnitte werden entladen.
 */
export class MarkdownPreview {
  readonly containerEl: HTMLElement;
  readonly previewEl: HTMLElement;
  readonly sizerEl: HTMLElement;
  /**
   * Kopf über den Abschnitten (`.mod-header`), etwa für die Eigenschaften der Notiz; bleibt beim
   * Neuzeichnen stehen.
   */
  readonly headerEl: HTMLElement;
  private sections: RenderedSection[] = [];
  private text = '';
  private sourcePath = '';
  private docId = createDocId();
  /** Zählt Darstellungen; ein überholter Durchlauf der Kette bricht ab. */
  private generation = 0;
  private readonly onToggleTask: ((line: number) => void) | undefined;

  constructor(
    private readonly service: MarkdownRenderService,
    options: MarkdownPreviewOptions,
  ) {
    const document = options.document;
    this.onToggleTask = options.onToggleTask;
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'markdown-reading-view';
    this.previewEl = document.createElement('div');
    this.previewEl.className = 'markdown-preview-view markdown-rendered';
    this.previewEl.tabIndex = -1;
    this.sizerEl = document.createElement('div');
    this.sizerEl.className = 'markdown-preview-sizer markdown-preview-section';
    this.headerEl = document.createElement('div');
    this.headerEl.className = 'mod-header mod-ui';
    this.sizerEl.append(this.headerEl);
    this.previewEl.append(this.sizerEl);
    this.containerEl.append(this.previewEl);
    this.previewEl.addEventListener('click', (event) => this.onClick(event));
    this.previewEl.addEventListener('auxclick', (event) => {
      if (event.button === 1) this.service.handleClick(event, this.sourcePath);
    });
    if (options.hoverParent) {
      service.watchLinkHover(this.previewEl, () => this.sourcePath, options.hoverParent);
    }
  }

  /** Der zuletzt dargestellte Text. */
  get(): string {
    return this.text;
  }

  /**
   * Stellt Text dar. Mit `clear` beginnt die Darstellung von vorn, etwa beim Wechsel der Datei;
   * sonst bleiben unveränderte Abschnitte stehen.
   * @returns erfüllt sich, wenn alle neuen Abschnitte die Post-Processor durchlaufen haben.
   */
  async set(text: string, sourcePath: string, clear = false): Promise<void> {
    if (clear || sourcePath !== this.sourcePath) this.clear();
    this.text = text;
    this.sourcePath = sourcePath;
    const generation = ++this.generation;
    const doc = MarkdownDocument.parse(text);

    const reusable = new Map<string, RenderedSection[]>();
    for (const entry of this.sections) {
      const list = reusable.get(entry.section.key);
      if (list) list.push(entry);
      else reusable.set(entry.section.key, [entry]);
    }
    const fresh: RenderedSection[] = [];
    const next = doc.sections.map((section) => {
      const kept = reusable.get(section.key)?.shift();
      if (kept) {
        kept.section = section;
        return kept;
      }
      const el = doc.render(section, { document: this.sizerEl.ownerDocument, docId: this.docId });
      const entry: RenderedSection = { section, el, children: [] };
      fresh.push(entry);
      return entry;
    });
    for (const list of reusable.values()) for (const entry of list) this.unloadSection(entry);
    this.sections = next;
    // Vorhandene Knoten werden nur umgehängt; was Plugins hineingesetzt haben, bleibt.
    this.sizerEl.replaceChildren(this.headerEl, ...next.map((entry) => entry.el));

    for (const entry of fresh) {
      if (generation !== this.generation) return;
      await this.service.processSection(entry.el, {
        docId: this.docId,
        sourcePath,
        containerEl: this.previewEl,
        owner: { addChild: (child) => this.addChild(entry, child) },
        sectionInfo: (el) => this.getSectionInfo(el),
      });
    }
  }

  /** Neu darstellen; `full` verwirft auch unveränderte Abschnitte. */
  async rerender(full = false): Promise<void> {
    await this.set(this.text, this.sourcePath, full);
  }

  /** Entfernt alle Abschnitte und entlädt ihre Kinder. */
  clear(): void {
    this.generation++;
    for (const entry of this.sections) this.unloadSection(entry);
    this.sections = [];
    this.sizerEl.replaceChildren(this.headerEl);
    this.docId = createDocId();
  }

  /** Zeilen des Abschnitts, in dem `el` steht; `text` ist die ganze Notiz. */
  getSectionInfo(el: HTMLElement): SectionInfo | null {
    const entry = this.sections.find((item) => item.el === el || item.el.contains(el));
    if (!entry) return null;
    return { text: this.text, lineStart: entry.section.lineStart, lineEnd: entry.section.lineEnd };
  }

  /** Nach einem Index-Lauf: Links ohne Ziel neu markieren, ohne neu zu rendern. */
  refreshLinks(): void {
    this.service.refreshLinks(this.sizerEl, this.sourcePath);
  }

  /** Scrollt zum Abschnitt, der die Zeile enthält. */
  scrollToLine(line: number): void {
    const entry =
      this.sections.find((item) => item.section.lineEnd >= line) ?? this.sections.at(-1);
    entry?.el.scrollIntoView({ block: 'start' });
  }

  getScroll(): number {
    return this.previewEl.scrollTop;
  }

  applyScroll(scroll: number): void {
    this.previewEl.scrollTop = scroll;
  }

  /** Entlädt alles; danach ist die Ansicht leer. */
  dispose(): void {
    this.clear();
    this.containerEl.remove();
  }

  private addChild(entry: RenderedSection, child: RenderChild): void {
    entry.children.push(child);
    child.load();
  }

  private unloadSection(entry: RenderedSection): void {
    for (const child of entry.children.splice(0).reverse()) {
      try {
        child.unload();
      } catch (error) {
        console.error('Fehler beim Entladen eines Abschnitts:', error);
      }
    }
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as Element | null;
    const checkbox = target?.closest?.<HTMLInputElement>('input.task-list-item-checkbox');
    if (checkbox) {
      // Der Haken folgt dem Text: Die Datei ändert sich, danach rendert der Abschnitt neu.
      event.preventDefault();
      const line = this.taskLine(checkbox);
      if (line !== null) this.onToggleTask?.(line);
      return;
    }
    this.service.handleClick(event, this.sourcePath);
  }

  private taskLine(checkbox: HTMLInputElement): number | null {
    const offset = Number(checkbox.dataset['line']);
    const entry = this.sections.find((item) => item.el.contains(checkbox));
    if (!entry || !Number.isInteger(offset)) return null;
    return entry.section.lineStart + offset;
  }
}
