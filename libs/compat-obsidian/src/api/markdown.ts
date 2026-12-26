import { t } from '@mycel/i18n';
import type {
  CodeBlockHandler,
  Disposable,
  PostProcessor,
  PostProcessorContext,
  RenderChild,
  SectionInfo,
  Workbench,
} from '@mycel/api-v2';
import { currentWorkbench, workbenchOf } from './app-context';
import type { App } from './app';
import { Component } from './component';

/** Abschnittszeilen, wie `obsidian.d.ts` sie als `MarkdownSectionInformation` beschreibt. */
export type MarkdownSectionInformation = SectionInfo;

/** Kontext eines Post-Processors (`MarkdownPostProcessorContext` in `obsidian.d.ts`). */
export interface MarkdownPostProcessorContext {
  docId: string;
  sourcePath: string;
  frontmatter: unknown;
  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): das Element um alle Abschnitte. Excalidraw sucht von dort
   * nach oben, ob eine Zeichnung in der Leseansicht, einer Einbettung oder einem Popover steht.
   */
  containerEl: HTMLElement;
  addChild(child: MarkdownRenderChild): void;
  getSectionInfo(el: HTMLElement): MarkdownSectionInformation | null;
}

/** Post-Processor eines Plugins; `sortOrder` darf als Eigenschaft an der Funktion hängen. */
export interface MarkdownPostProcessor {
  (el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<unknown> | void;
  sortOrder?: number;
}

/**
 * Kind eines gerenderten Abschnitts (Bauplan 6.2, Stufe 2). Wird entladen, wenn der Abschnitt
 * ersetzt oder die Ansicht geschlossen wird.
 */
export class MarkdownRenderChild extends Component {
  containerEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    super();
    this.containerEl = containerEl;
  }
}

/** Ein Kind aus API v2 als `Component`, damit es am Lebenszyklus einer Plugin-Komponente hängt. */
class RenderChildComponent extends Component {
  constructor(private readonly child: RenderChild) {
    super();
  }

  override onload(): void {
    this.child.load();
  }

  override onunload(): void {
    this.child.unload();
  }
}

function toContext(context: PostProcessorContext): MarkdownPostProcessorContext {
  return {
    docId: context.docId,
    sourcePath: context.sourcePath,
    frontmatter: context.frontmatter,
    containerEl: context.containerEl,
    addChild: (child) => context.addChild(child),
    getSectionInfo: (el) => context.getSectionInfo(el),
  };
}

/** Post-Processor eines Plugins in der Form von API v2. */
export function adaptPostProcessor(processor: MarkdownPostProcessor): PostProcessor {
  return (el, context) => processor(el, toContext(context));
}

/** Codeblock-Handler eines Plugins in der Form von API v2. */
export function adaptCodeBlockHandler(
  handler: (
    source: string,
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
  ) => Promise<unknown> | void,
): CodeBlockHandler {
  return (source, el, context) => handler(source, el, toContext(context));
}

function rendererOf(workbench: Workbench) {
  const renderer = workbench.markdownRenderer;
  if (!renderer) throw new Error(t('pluginErrors.readingViewNotReady'));
  return renderer;
}

/** Blöcke, durch die alle Post-Processor schon gelaufen sind, siehe `postProcess`. */
const postProcessed = new WeakSet<Element>();

async function renderInto(
  workbench: Workbench,
  markdown: string,
  el: HTMLElement,
  sourcePath: string,
  component: Component,
): Promise<void> {
  const owner = {
    addChild: (child: RenderChild) => void component.addChild(new RenderChildComponent(child)),
  };
  // Ohne Abschnitts-Hüllen: Plugins erwarten die Blöcke direkt in `el`.
  // Fehlender Text (`undefined` aus JavaScript) ist leer.
  const renderer = rendererOf(workbench);
  if (typeof el.nodeType === 'number') {
    await renderer.render(markdown ?? '', el, sourcePath, owner, { flat: true });
    return;
  }
  // Better Export PDF übergibt statt eines Elements ein Objekt, das den fertigen Behälter über
  // `appendChild` entgegennimmt; seine Ausnahme darin bricht mit Absicht ab.
  const container = workbench.document.createElement('div');
  await renderer.render(markdown ?? '', container, sourcePath, owner, { flat: true });
  for (const child of container.children) postProcessed.add(child);
  (el as Pick<Node, 'appendChild'>).appendChild(container);
}

/**
 * Rendert Markdown in ein Element (Bauplan 6.2, Stufe 1). Links, Einbettungen und die
 * Post-Processor-Kette laufen wie in der Leseansicht; alles, was dabei an Kindern entsteht, hängt
 * an `component` und wird mit ihr entladen.
 */
export abstract class MarkdownRenderer extends MarkdownRenderChild {
  app: App;
  hoverPopover: unknown = null;

  constructor(app: App, containerEl: HTMLElement) {
    super(containerEl);
    this.app = app;
  }

  abstract get file(): unknown;

  static render(
    app: App,
    markdown: string,
    el: HTMLElement,
    sourcePath: string,
    component: Component,
  ): Promise<void> {
    return renderInto(workbenchOf(app), markdown, el, sourcePath, component);
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): schickt fertiges HTML durch die Post-Processor-Kette.
   * Better Export PDF bricht `render` vor diesem Schritt ab und holt ihn hier nach; in Mycel ist
   * er für solche Blöcke schon gelaufen und darf kein zweites Mal laufen.
   */
  static async postProcess(
    app: App,
    context: Omit<MarkdownPostProcessorContext, 'containerEl'> & {
      el: HTMLElement;
      containerEl?: HTMLElement;
    },
  ): Promise<void> {
    const { el, containerEl = el } = context;
    if ([...el.querySelectorAll('*')].some((child) => postProcessed.has(child))) return;
    for (const processor of workbenchOf(app).postProcessors.list()) {
      try {
        // Der Kontext eines Plugins ist der aus API v2 in anderer Typisierung.
        await processor(el, { ...context, containerEl } as PostProcessorContext);
      } catch (error) {
        console.error('Ein Post-Processor ist gescheitert:', error);
      }
    }
  }

  /** @deprecated Wie in `obsidian.d.ts`: `MarkdownRenderer.render` verwenden. */
  static renderMarkdown(
    markdown: string,
    el: HTMLElement,
    sourcePath: string,
    component: Component,
  ): Promise<void> {
    return renderInto(currentWorkbench(), markdown, el, sourcePath, component);
  }
}

/** Anmeldungen über die statischen Methoden, damit `unregisterPostProcessor` sie findet. */
const staticRegistrations = new Map<MarkdownPostProcessor, Disposable>();

/**
 * Globale Post-Processor-Kette (`MarkdownPreviewRenderer` in `obsidian.d.ts`). Ältere Plugins
 * melden sich hier statt über `Plugin.registerMarkdownPostProcessor` an; sie müssen sich selbst
 * wieder abmelden.
 */
export class MarkdownPreviewRenderer {
  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): die Codeblock-Processor nach Sprache. Plugins prüfen
   * damit, ob schon jemand eine Sprache rendert (Code Styler). Bei jedem Zugriff eine Kopie.
   */
  static get codeBlockPostProcessors(): Record<string, MarkdownPostProcessor> {
    return Object.fromEntries(
      [...currentWorkbench().postProcessors.codeBlocks()].map(([language, processor]) => [
        language,
        (el: HTMLElement, ctx: MarkdownPostProcessorContext) =>
          // Der Kontext eines Plugins ist der aus API v2 in anderer Typisierung.
          Promise.resolve(processor(el, ctx as PostProcessorContext)),
      ]),
    );
  }

  static registerPostProcessor(postProcessor: MarkdownPostProcessor, sortOrder?: number): void {
    MarkdownPreviewRenderer.unregisterPostProcessor(postProcessor);
    const registration = currentWorkbench().postProcessors.register(
      adaptPostProcessor(postProcessor),
      sortOrder ?? postProcessor.sortOrder ?? 0,
    );
    staticRegistrations.set(postProcessor, registration);
  }

  static unregisterPostProcessor(postProcessor: MarkdownPostProcessor): void {
    staticRegistrations.get(postProcessor)?.dispose();
    staticRegistrations.delete(postProcessor);
  }

  static createCodeBlockPostProcessor(
    language: string,
    handler: (
      source: string,
      el: HTMLElement,
      ctx: MarkdownPostProcessorContext,
    ) => Promise<unknown> | void,
  ): (el: HTMLElement, ctx: MarkdownPostProcessorContext) => void {
    return (el, ctx) => {
      const key = language.toLowerCase();
      const blocks = [...el.querySelectorAll('pre > code')].filter((code) =>
        [...code.classList].some((name) => name.toLowerCase() === `language-${key}`),
      );
      for (const code of blocks) {
        const pre = code.parentElement;
        if (!pre) continue;
        const container = el.ownerDocument.createElement('div');
        container.className = `block-language-${key}`;
        pre.replaceWith(container);
        void handler((code.textContent ?? '').replace(/\n$/, ''), container, ctx);
      }
    };
  }
}
