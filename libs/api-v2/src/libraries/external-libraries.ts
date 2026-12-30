import { t } from '@mycel/i18n';
import { sanitizeSvg, type CodeToken, type RichRenderer } from '@mycel/markdown';
import { toDisposable, type Disposable } from '../lifecycle/disposable';
import { codeTokens, type PrismToken } from './code-tokens';
import { diagramThemeVariables } from './diagram-theme';
import { fillMathJaxRangeGaps, type MathJaxRange } from './mathjax-ranges';
import type { PdfJsApi, PdfLoadingTask } from './pdf-types';
import { PRISM_LANGUAGES } from './prism-languages';
import { domScriptLoader, type ScriptLoader } from './script-loader';

/** Der Teil von `window.MathJax`, den Mycel nutzt. */
export interface MathJaxApi {
  readonly startup: { readonly promise: Promise<unknown> };
  tex2chtml(source: string, options: { display: boolean }): HTMLElement;
  chtmlStylesheet(): HTMLElement;
  texReset?(): void;
  /** Module von MathJax; Mycel braucht nur die Unicode-Bereiche (siehe `fillMathJaxRangeGaps`). */
  readonly _?: {
    readonly core?: {
      readonly MmlTree?: { readonly OperatorDictionary?: { readonly RANGES?: MathJaxRange[] } };
    };
  };
}

/** Der Teil von `window.mermaid`, den Mycel nutzt. */
export interface MermaidApi {
  initialize(config: Record<string, unknown>): void;
  render(id: string, source: string): Promise<{ svg: string }>;
}

/** Der Teil von `window.Prism`, den Mycel nutzt. */
export interface PrismApi {
  readonly languages: Record<string, unknown>;
  tokenize(code: string, grammar: unknown): PrismToken[];
  highlightElement(element: Element): void;
}

type LibraryWindow = Window & {
  MathJax?: unknown;
  mermaid?: unknown;
  Prism?: unknown;
  pdfjsLib?: unknown;
  PIXI?: unknown;
};

export interface ExternalLibrariesOptions {
  /** Hauptdokument; die Bibliotheken laufen in seinem Fenster. */
  readonly document: Document;
  /**
   * Ordner mit `mathjax/`, `mermaid/`, `prism/`, `pdfjs/` und `pixi/`; Standard `vendor/` neben
   * der Seite.
   */
  readonly baseUrl?: string;
  readonly loadScript?: ScriptLoader;
  readonly onError?: (error: unknown) => void;
}

const MATH_STYLE_ID = 'MJX-CHTML-styles';

/**
 * MathJax, Mermaid, Prism und PDF.js (Bauplan 5, P4 und 8): erst geladen, wenn eine Notiz, eine
 * Ansicht oder ein Plugin sie braucht, aus Dateien der App, also auch ohne Netz.
 *
 * Eigene Leseansicht, Live Preview, PDF-Ansicht und die Plugin-API (`loadMathJax`, `renderMath`,
 * `loadMermaid`, `loadPrism`, `loadPdfJs`) nutzen dieselben Instanzen.
 */
export class ExternalLibraries implements RichRenderer {
  private readonly document: Document;
  private readonly baseUrl: string;
  private readonly loadScript: ScriptLoader;
  private readonly onError: (error: unknown) => void;
  private mathPromise: Promise<MathJaxApi> | null = null;
  private mathApi: MathJaxApi | null = null;
  private mermaidPromise: Promise<MermaidApi> | null = null;
  private prismPromise: Promise<PrismApi> | null = null;
  private prismApi: PrismApi | null = null;
  private pdfPromise: Promise<PdfJsApi> | null = null;
  private pixiPromise: Promise<unknown> | null = null;
  private flushScheduled = false;
  /** Zählt Themewechsel; Diagramme tragen Farben fest im SVG und müssen neu entstehen. */
  private themeGeneration = 0;
  private diagramCounter = 0;
  /** Mermaid hat globalen Zustand; Diagramme entstehen deshalb nacheinander. */
  private diagramQueue: Promise<unknown> = Promise.resolve();
  private readonly diagramDocuments = new Set<Document>();
  private readonly redrawListeners = new Set<() => void>();

  constructor(options: ExternalLibrariesOptions) {
    this.document = options.document;
    this.baseUrl =
      options.baseUrl ?? new URL('vendor/', options.document.baseURI || 'file:///').href;
    this.loadScript = options.loadScript ?? domScriptLoader(options.document);
    this.onError =
      options.onError ?? ((error) => console.error('Darstellung fehlgeschlagen:', error));
  }

  private get window(): LibraryWindow {
    const view = this.document.defaultView;
    if (!view) throw new Error(t('internalErrors.documentWithoutWindow'));
    return view as LibraryWindow;
  }

  /** Lädt MathJax (TeX nach CHTML) und liefert `window.MathJax`. */
  loadMathJax(): Promise<MathJaxApi> {
    this.mathPromise ??= this.startMathJax().catch((error: unknown) => {
      this.mathPromise = null;
      throw error;
    });
    return this.mathPromise;
  }

  private async startMathJax(): Promise<MathJaxApi> {
    const window = this.window;
    window.MathJax = {
      // `ui/safe` verwirft etwa `javascript:`-Ziele aus `\href`; der Renderer hat Node-Zugriff.
      loader: { load: ['ui/safe'], paths: { mathjax: `${this.baseUrl}mathjax` } },
      startup: { typeset: false },
      chtml: { fontURL: `${this.baseUrl}mathjax/output/chtml/fonts/woff-v2` },
    };
    await this.loadScript(`${this.baseUrl}mathjax/tex-chtml-full.js`);
    const api = window.MathJax as MathJaxApi;
    await api.startup.promise;
    // Fehler in MathJax 3.2.2: Zeichen wie `€` ließen die ganze Formel scheitern.
    const ranges = api._?.core?.MmlTree?.OperatorDictionary?.RANGES;
    if (ranges) fillMathJaxRangeGaps(ranges);
    this.mathApi = api;
    return api;
  }

  /**
   * Eine Formel als Element (`renderMath`). Ist MathJax noch nicht geladen, kommt ein
   * Platzhalter zurück, der sich nachträglich füllt.
   */
  renderMath(source: string, display: boolean, document: Document = this.document): HTMLElement {
    const el = document.createElement('span');
    el.className = `math ${display ? 'math-block' : 'math-inline'}`;
    void this.fillMath(el, source, display);
    return el;
  }

  /** Setzt die Formel in `el` ein; bei Fehlern bleibt der Quelltext stehen. */
  fillMath(el: HTMLElement, source: string, display: boolean): Promise<void> {
    const fill = (api: MathJaxApi) => {
      const output = api.tex2chtml(source, { display });
      el.replaceChildren(el.ownerDocument.importNode(output, true));
      el.classList.add('is-loaded');
      this.scheduleMathFlush();
      if (!display) this.markWhenTooWide(el);
    };
    const fail = (error: unknown) => {
      el.textContent = source;
      el.classList.add('mod-error');
      el.title = t('rendering.mathFailed');
      this.onError(error);
    };
    // Synchron, sobald geladen: `renderMath` liefert dann ein fertiges Element.
    if (this.mathApi) {
      try {
        fill(this.mathApi);
      } catch (error) {
        fail(error);
      }
      return Promise.resolve();
    }
    el.textContent = source;
    return this.loadMathJax().then(fill).catch(fail);
  }

  /** Merkt an, wenn eine Formel im Satz nicht in ihre Zeile passt; messen lässt sie sich erst im Dokument. */
  private markWhenTooWide(el: HTMLElement): void {
    const view = el.ownerDocument.defaultView;
    // `mjx-container` ist `inline` und hat für den Observer nie eine Größe; das Element darin schon.
    const formula = el.firstElementChild?.firstElementChild;
    if (!view?.ResizeObserver || !formula) return;
    const observer = new view.ResizeObserver(() => {
      const { width } = formula.getBoundingClientRect();
      if (width === 0) return;
      let block = el.parentElement;
      while (block && view.getComputedStyle(block).display === 'inline')
        block = block.parentElement;
      // Ihre volle Breite hat sie erst, wenn die Styles von MathJax da sind; deshalb bei jeder Änderung.
      if (block) el.classList.toggle('mod-wide', width > block.clientWidth);
    });
    observer.observe(formula);
  }

  private scheduleMathFlush(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      this.flushMath();
    });
  }

  /**
   * Schreibt das Stylesheet zu den gesetzten Formeln in den Kopf (`finishRenderMath`). Popouts
   * spiegeln den Kopf und bekommen es mit.
   *
   * MathJax erzeugt das CSS je Zeichen erst, wenn es gebraucht wird (`adaptiveCSS`): Beim ersten
   * Aufruf liefert `chtmlStylesheet()` ein `<style>` mit Text, danach fügt es neue Regeln nur per
   * `sheet.insertRule` in **dasselbe** Element ein. Das Element muss deshalb selbst im Dokument
   * hängen; eine Kopie bliebe beim ersten Stand, und Buchstaben späterer Formeln fehlten. Weil
   * `insertRule` den Text nicht ändert, die Popouts aber den Text spiegeln, schreibt Mycel die
   * Regeln danach als Text zurück.
   */
  flushMath(): void {
    if (!this.mathApi) return;
    const style = this.mathApi.chtmlStylesheet();
    style.id = MATH_STYLE_ID;
    const current = this.document.getElementById(MATH_STYLE_ID);
    if (current !== style) {
      // Beim ersten Aufruf steht alles im Text; ab jetzt hat das Element ein `sheet`.
      if (current) current.replaceWith(style);
      else this.document.head.append(style);
      return;
    }
    const sheet = (style as HTMLStyleElement).sheet;
    if (!sheet) return;
    const text = Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
    if (style.textContent !== text) style.textContent = text;
  }

  /** Lädt Mermaid und liefert `window.mermaid`, mit den Farben des aktuellen Themes. */
  loadMermaid(): Promise<MermaidApi> {
    this.mermaidPromise ??= this.loadScript(`${this.baseUrl}mermaid/mermaid.min.js`)
      .then(() => {
        const api = this.window.mermaid as MermaidApi;
        this.configureMermaid(api);
        return api;
      })
      .catch((error: unknown) => {
        this.mermaidPromise = null;
        throw error;
      });
    return this.mermaidPromise;
  }

  private configureMermaid(api: MermaidApi): void {
    api.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      // Ohne `foreignObject`: Beschriftungen bleiben reines SVG und überstehen den Sanitizer.
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      theme: 'base',
      themeVariables: diagramThemeVariables(this.document.body),
    });
  }

  /** Zeichnet ein Diagramm in `el`; bei Syntaxfehlern steht dort die Meldung samt Quelltext. */
  renderDiagram(el: HTMLElement, source: string): Promise<void> {
    el.classList.add('mermaid');
    el.dataset['source'] = source;
    this.diagramDocuments.add(el.ownerDocument);
    if (!el.firstChild) el.textContent = t('rendering.drawingDiagram');
    const next = this.diagramQueue.then(async () => {
      try {
        const api = await this.loadMermaid();
        const { svg } = await api.render(`mycel-mermaid-${++this.diagramCounter}`, source);
        el.replaceChildren(sanitizeSvg(svg, el.ownerDocument));
        el.classList.remove('mod-error');
        el.classList.add('is-loaded');
      } catch (error) {
        this.showDiagramError(el, source, error);
      }
    });
    this.diagramQueue = next;
    return next;
  }

  private showDiagramError(el: HTMLElement, source: string, error: unknown): void {
    const document = el.ownerDocument;
    const message = document.createElement('div');
    message.className = 'mermaid-error-message';
    const reason = error instanceof Error ? error.message : String(error);
    message.textContent = t('rendering.diagramFailed', { reason });
    const code = document.createElement('pre');
    code.textContent = source;
    el.replaceChildren(message, code);
    el.classList.add('mod-error');
  }

  /** Nach einem Themewechsel: Diagramme in den neuen Farben zeichnen. */
  async refreshTheme(): Promise<void> {
    this.themeGeneration++;
    if (!this.mermaidPromise) return;
    this.configureMermaid(await this.mermaidPromise);
    for (const listener of this.redrawListeners) listener();
    const pending: Promise<void>[] = [];
    for (const document of this.diagramDocuments) {
      if (document !== this.document && !document.defaultView) {
        this.diagramDocuments.delete(document);
        continue;
      }
      for (const el of document.querySelectorAll<HTMLElement>('.mermaid[data-source]')) {
        pending.push(this.renderDiagram(el, el.dataset['source'] ?? ''));
      }
    }
    await Promise.all(pending);
  }

  /** Für Editoren, die nach einem Themewechsel neu zeichnen müssen. */
  onRedraw(listener: () => void): Disposable {
    this.redrawListeners.add(listener);
    return toDisposable(() => this.redrawListeners.delete(listener));
  }

  /** Lädt Prism samt der üblichen Sprachen und liefert `window.Prism`. */
  loadPrism(): Promise<PrismApi> {
    this.prismPromise ??= this.startPrism().catch((error: unknown) => {
      this.prismPromise = null;
      throw error;
    });
    return this.prismPromise;
  }

  private async startPrism(): Promise<PrismApi> {
    const window = this.window;
    // `manual`: Prism soll nicht von sich aus das ganze Dokument färben.
    window.Prism ??= { manual: true, disableWorkerMessageHandler: true };
    await this.loadScript(`${this.baseUrl}prism/prism-core.min.js`);
    for (const language of PRISM_LANGUAGES) {
      await this.loadScript(`${this.baseUrl}prism/prism-${language}.min.js`);
    }
    this.prismApi = window.Prism as PrismApi;
    return this.prismApi;
  }

  /**
   * Lädt PixiJS und liefert `window.PIXI` (`loadPixi`). Die eigene Graph-Ansicht bündelt PixiJS
   * selbst; Plugins bekommen so eine Instanz, die sie verändern dürfen, ohne den Graphen zu
   * treffen.
   */
  loadPixi(): Promise<unknown> {
    this.pixiPromise ??= this.loadScript(`${this.baseUrl}pixi/pixi.min.js`)
      .then(() => {
        const api = this.window.PIXI;
        if (!api) throw new Error(t('internalErrors.pixiMissing'));
        return api;
      })
      .catch((error: unknown) => {
        this.pixiPromise = null;
        throw error;
      });
    return this.pixiPromise;
  }

  /** Lädt PDF.js samt Worker und liefert `window.pdfjsLib`. */
  loadPdfJs(): Promise<PdfJsApi> {
    this.pdfPromise ??= this.startPdfJs().catch((error: unknown) => {
      this.pdfPromise = null;
      throw error;
    });
    return this.pdfPromise;
  }

  private async startPdfJs(): Promise<PdfJsApi> {
    const url = `${this.baseUrl}pdfjs/pdf.min.mjs`;
    await this.loadScript(url, { module: true });
    // Ein Modul, das beim Ausführen scheitert, meldet trotzdem `load`.
    const api = this.window.pdfjsLib as PdfJsApi | undefined;
    if (!api) throw new Error(t('rendering.pdfFailed'));
    api.GlobalWorkerOptions.workerSrc = `${this.baseUrl}pdfjs/pdf.worker.min.mjs`;
    addDocumentDestroy(api);
    return api;
  }

  /**
   * Öffnet ein PDF mit den mitgelieferten Zeichentabellen, Schriften und Bilddekodern.
   * `ownerDocument` ist das Fenster, in dem gezeichnet wird; dorthin lädt PDF.js eingebettete
   * Schriften. Die Daten gehen an den Worker über und sind danach leer.
   */
  async openPdf(data: Uint8Array, ownerDocument: Document): Promise<PdfLoadingTask> {
    const api = await this.loadPdfJs();
    const folder = `${this.baseUrl}pdfjs/`;
    return api.getDocument({
      data,
      ownerDocument,
      cMapUrl: `${folder}cmaps/`,
      cMapPacked: true,
      // Nur die freien Schriften liegen bei; den Rest ersetzen Schriften des Systems.
      standardFontDataUrl: `${folder}standard_fonts/`,
      wasmUrl: `${folder}wasm/`,
      iccUrl: `${folder}iccs/`,
      // XFA-Formulare brächten eigenes DOM und Skripte; der Renderer hat Node-Zugriff.
      enableXfa: false,
      // Nur Fehler: Viele PDFs bringen ungenaue Schriften mit und füllten sonst die Konsole.
      verbosity: 0,
    });
  }

  /** Färbt die Codeblöcke in `root`, deren Sprache Prism kennt. */
  async highlightCodeBlocks(root: Element): Promise<void> {
    const blocks = [...root.querySelectorAll('pre > code[class*="language-"]')];
    if (blocks.length === 0) return;
    try {
      const prism = await this.loadPrism();
      for (const code of blocks) {
        if (grammarFor(prism, languageOf(code))) prism.highlightElement(code);
      }
    } catch (error) {
      this.onError(error);
    }
  }

  math(source: string, display: boolean, document: Document): HTMLElement {
    return this.renderMath(source, display, document);
  }

  diagram(source: string, document: Document): HTMLElement {
    const el = document.createElement('div');
    void this.renderDiagram(el, source);
    return el;
  }

  tokenize(code: string, language: string, ready: () => void): readonly CodeToken[] | null {
    const prism = this.prismApi;
    if (!prism) {
      void this.loadPrism().then(ready, this.onError);
      return null;
    }
    const grammar = grammarFor(prism, language);
    return grammar ? codeTokens(prism.tokenize(code, grammar)) : [];
  }

  generation(): number {
    return this.themeGeneration;
  }
}

function languageOf(code: Element): string {
  const name = [...code.classList].find((value) => value.startsWith('language-'));
  return name?.slice('language-'.length) ?? '';
}

/** Nur eigene Einträge: `languages` trägt auch Hilfsfunktionen wie `extend`. */
function grammarFor(prism: PrismApi, language: string): unknown {
  const key = language.toLowerCase();
  if (!Object.hasOwn(prism.languages, key)) return null;
  const grammar = prism.languages[key];
  return typeof grammar === 'object' ? grammar : null;
}

/**
 * PDF.js 6 schließt ein Dokument nur noch über `loadingTask.destroy()`. Plugins
 * (Excalidraw) rufen weiter `document.destroy()` auf; ohne es bliebe jedes ihrer PDFs im Speicher.
 */
function addDocumentDestroy(api: PdfJsApi): void {
  const { getDocument } = api;
  api.getDocument = (source) => {
    const task = getDocument.call(api, source);
    // Vor allen anderen angemeldet, also schon ergänzt, wenn ein Plugin das Dokument bekommt.
    task.promise.then(
      (document) => {
        document.destroy ??= () => task.destroy();
      },
      // Den Fehler meldet, wer das Dokument angefordert hat.
      () => undefined,
    );
    return task;
  };
}
