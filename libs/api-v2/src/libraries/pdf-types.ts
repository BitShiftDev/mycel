/**
 * Der Teil von `window.pdfjsLib`, den Mycel nutzt (PDF.js, Bauplan 5, P4 und 8). Eigene
 * Schnittstellen statt der Typen aus `pdfjs-dist`, damit Tests mit kleinen Nachbauten auskommen.
 */
export interface PdfViewport {
  /** Maße der Seite in CSS-Pixeln bei diesem Maßstab. */
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  /** Größe einer Einheit der Seite in Punkten; meist 1. */
  readonly userUnit?: number;
}

export interface PdfRenderTask {
  readonly promise: Promise<unknown>;
  cancel(): void;
}

/** Ein Textstück in Lesereihenfolge; Marken im Dokument haben kein `str`. */
export interface PdfTextItem {
  readonly str?: string;
  /** Danach beginnt eine neue Zeile. */
  readonly hasEOL?: boolean;
  /** Lage auf der Seite; die letzten beiden Zahlen sind links und unten. */
  readonly transform?: readonly number[];
  /** Schrifthöhe. */
  readonly height?: number;
}

export interface PdfPageProxy {
  getViewport(options: { scale: number }): PdfViewport;
  render(options: {
    canvas: HTMLCanvasElement;
    viewport: PdfViewport;
    transform: number[] | null;
  }): PdfRenderTask;
  /** Text der Seite als Strom für die Textebene. */
  streamTextContent(options?: Record<string, unknown>): unknown;
  /** Der ganze Text der Seite, für die Suche. */
  getTextContent(): Promise<{ readonly items: readonly PdfTextItem[] }>;
  /** Gibt die Zwischenspeicher der Seite frei. */
  cleanup(): unknown;
}

export interface PdfDocumentProxy {
  readonly numPages: number;
  getPage(pageNumber: number): Promise<PdfPageProxy>;
  /** Nur für Plugins; Mycel schließt über {@link PdfLoadingTask.destroy}. */
  destroy?: () => Promise<void>;
}

export interface PdfLoadingTask {
  readonly promise: Promise<PdfDocumentProxy>;
  /** Wird gerufen, wenn die Datei ein Passwort verlangt; `reason` aus `PasswordResponses`. */
  onPassword: ((update: (password: string) => void, reason: number) => void) | null;
  destroy(): Promise<void>;
}

export interface PdfTextLayer {
  /** Je Textstück ein Element, in der Reihenfolge des Dokuments. */
  readonly textDivs: readonly HTMLElement[];
  render(): Promise<unknown>;
  cancel(): void;
}

export interface PdfJsApi {
  readonly GlobalWorkerOptions: { workerSrc: string };
  readonly PasswordResponses: { readonly INCORRECT_PASSWORD: number };
  getDocument(source: Record<string, unknown>): PdfLoadingTask;
  readonly TextLayer: new (options: {
    textContentSource: unknown;
    container: HTMLElement;
    viewport: PdfViewport;
  }) => PdfTextLayer;
}
