import { t } from '@mycel/i18n';
import { type Disposable, toDisposable } from '../lifecycle/disposable';

/** Zeilen eines gerenderten Abschnitts (`MarkdownSectionInformation` in `obsidian.d.ts`). */
export interface SectionInfo {
  /**
   * Text der ganzen Notiz, nicht nur des Abschnitts: Plugins schneiden den Abschnitt selbst mit
   * `lineStart` und `lineEnd` heraus.
   */
  readonly text: string;
  /** Erste und letzte Zeile des Abschnitts, ab 0. */
  readonly lineStart: number;
  readonly lineEnd: number;
}

/**
 * Etwas mit Lebenszyklus, das an einem gerenderten Abschnitt hängt. Wird der Abschnitt ersetzt
 * oder die Ansicht geschlossen, ruft die Leseansicht `unload()`. Passt auf `Component` der
 * Kompatibilitätsschicht.
 */
export interface RenderChild {
  load(): void;
  unload(): void;
}

/** Was ein Post-Processor zu seinem Abschnitt erfährt (`MarkdownPostProcessorContext`). */
export interface PostProcessorContext {
  /** Zufällige ID dieser Darstellung der ganzen Notiz. */
  readonly docId: string;
  /** Pfad der Notiz; Links im Abschnitt gelten relativ dazu. */
  readonly sourcePath: string;
  readonly frontmatter: Readonly<Record<string, unknown>> | null | undefined;
  /**
   * Das Element um alle Abschnitte dieser Darstellung: `.markdown-preview-view` der Leseansicht
   * oder einer eingebetteten Notiz, sonst das Element, in das jemand rendert. Der Abschnitt selbst
   * kann noch lose sein.
   */
  readonly containerEl: HTMLElement;
  /** Hängt ein Kind an den Abschnitt; es wird mit ihm entladen. */
  addChild(child: RenderChild): void;
  /** Zeilen des Abschnitts, zu dem `el` gehört; `null`, wenn die Ansicht es nicht weiß. */
  getSectionInfo(el: HTMLElement): SectionInfo | null;
}

/** Bearbeitet einen gerenderten Abschnitt, etwa um Diagramme oder Bedienelemente einzusetzen. */
export type PostProcessor = (
  el: HTMLElement,
  context: PostProcessorContext,
) => Promise<unknown> | void;

/** Rendert einen Codeblock einer Sprache selbst, etwa ```` ```dataview ````. */
export type CodeBlockHandler = (
  source: string,
  el: HTMLElement,
  context: PostProcessorContext,
) => Promise<unknown> | void;

export class DuplicateCodeBlockError extends Error {
  constructor(readonly language: string) {
    super(t('errors.codeBlockExists', { language }));
    this.name = 'DuplicateCodeBlockError';
  }
}

interface Entry {
  readonly processor: PostProcessor;
  readonly sortOrder: number;
  readonly sequence: number;
}

/** Codeblöcke laufen vor gewöhnlichen Post-Processorn, damit diese das Ergebnis sehen. */
export const CODE_BLOCK_SORT_ORDER = -100;

/**
 * Die Post-Processor-Kette der Leseansicht (Bauplan 5, P2; Bauplan 6.2:
 * `registerMarkdownPostProcessor`, `registerMarkdownCodeBlockProcessor`). Eigene Funktionen und
 * Plugins melden sich hier gleichermaßen an.
 */
export class PostProcessorRegistry {
  private readonly entries: Entry[] = [];
  private readonly languages = new Map<string, PostProcessor>();
  private readonly listeners = new Set<() => void>();
  private sequence = 0;
  private notifying = false;

  /** Kleinere `sortOrder` läuft früher; bei Gleichstand gilt die Reihenfolge der Anmeldung. */
  register(processor: PostProcessor, sortOrder = 0): Disposable {
    const entry: Entry = { processor, sortOrder, sequence: this.sequence++ };
    this.entries.push(entry);
    this.entries.sort((a, b) => a.sortOrder - b.sortOrder || a.sequence - b.sequence);
    return toDisposable(() => {
      const index = this.entries.indexOf(entry);
      if (index >= 0) this.entries.splice(index, 1);
    });
  }

  /**
   * Ersetzt Codeblöcke einer Sprache durch `div.block-language-<sprache>` und übergibt ihren
   * Quelltext dem Handler. Je Sprache gibt es höchstens einen.
   */
  registerCodeBlock(
    language: string,
    handler: CodeBlockHandler,
    sortOrder = CODE_BLOCK_SORT_ORDER,
  ): Disposable {
    const key = language.toLowerCase();
    if (this.languages.has(key)) throw new DuplicateCodeBlockError(language);
    const processor = codeBlockProcessor(key, handler);
    this.languages.set(key, processor);
    const registration = this.register(processor, sortOrder);
    this.notify();
    return toDisposable(() => {
      registration.dispose();
      this.languages.delete(key);
      this.notify();
    });
  }

  /**
   * `listener` läuft, nachdem sich geändert hat, welche Sprachen ein Handler rendert; einmal, auch
   * wenn ein Plugin gleich mehrere anmeldet. Offene Notizen zeichnen sich dann neu, denn Plugins
   * laden oft erst nach ihnen und lassen sich jederzeit abschalten.
   */
  onCodeBlocksChange(listener: () => void): Disposable {
    this.listeners.add(listener);
    return toDisposable(() => this.listeners.delete(listener));
  }

  private notify(): void {
    if (this.notifying) return;
    this.notifying = true;
    setTimeout(() => {
      this.notifying = false;
      for (const listener of [...this.listeners]) listener();
    });
  }

  /** Ob ein Handler Codeblöcke dieser Sprache rendert. */
  hasCodeBlock(language: string): boolean {
    return this.languages.has(language.toLowerCase());
  }

  /** Die Codeblock-Processor nach Sprache (kleingeschrieben). */
  codeBlocks(): ReadonlyMap<string, PostProcessor> {
    return this.languages;
  }

  /** Alle Post-Processor in Ausführungsreihenfolge. */
  list(): PostProcessor[] {
    return this.entries.map((entry) => entry.processor);
  }
}

/** Post-Processor, der Codeblöcke einer Sprache an einen Handler gibt. */
export function codeBlockProcessor(language: string, handler: CodeBlockHandler): PostProcessor {
  const key = language.toLowerCase();
  return async (el, context) => {
    const blocks = [...el.querySelectorAll('pre > code')].filter((code) =>
      [...code.classList].some((name) => name.toLowerCase() === `language-${key}`),
    );
    for (const code of blocks) {
      const pre = code.parentElement;
      if (!pre) continue;
      const container = el.ownerDocument.createElement('div');
      container.className = `block-language-${key}`;
      pre.replaceWith(container);
      // Der Renderer hängt an jeden Codeblock einen Zeilenumbruch an; der Handler bekommt ihn nicht.
      await handler((code.textContent ?? '').replace(/\n$/, ''), container, context);
    }
  };
}
