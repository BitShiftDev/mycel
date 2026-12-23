/**
 * Kleiner Nachbau von PDF.js für Unit-Tests: Die „Datei“ ist Text wie `pdf:5` (fünf Seiten),
 * `geheim:sesam:2` (Passwort „sesam“, zwei Seiten) oder irgendetwas anderes (kein PDF).
 */
import { ExternalLibraries } from '../../libraries/external-libraries';
import type { PdfJsApi, PdfLoadingTask, PdfPageProxy } from '../../libraries/pdf-types';

export interface FakePdfLog {
  /** Parameter jedes `getDocument`-Aufrufs. */
  readonly sources: Record<string, unknown>[];
  readonly drawn: number[];
  readonly cleaned: number[];
  destroyed: number;
  readonly scripts: { url: string; module: boolean }[];
}

/** Seiten sind 600 × 800 Punkte. */
function page(number: number, log: FakePdfLog): PdfPageProxy {
  return {
    getViewport: ({ scale }) => ({ width: 600 * scale, height: 800 * scale, scale }),
    render: () => {
      log.drawn.push(number);
      return { promise: Promise.resolve(), cancel() {} };
    },
    streamTextContent: () => `Text auf Seite ${number}`,
    getTextContent: async () => ({ items: [{ str: `Text auf Seite ${number}` }] }),
    cleanup: () => log.cleaned.push(number),
  };
}

function loadingTask(text: string, log: FakePdfLog): PdfLoadingTask {
  const task: PdfLoadingTask = {
    promise: undefined as never,
    onPassword: null,
    destroy: async () => {
      log.destroyed++;
    },
  };
  const pages = (count: number) => ({
    numPages: count,
    getPage: async (number: number) => page(number, log),
  });
  const promise = new Promise<ReturnType<typeof pages>>((resolve, reject) => {
    setTimeout(() => {
      const secret = /^geheim:(\w+):(\d+)$/.exec(text);
      const open = /^pdf:(\d+)$/.exec(text);
      if (open) resolve(pages(Number(open[1])));
      else if (secret) {
        const ask = (reason: number) =>
          task.onPassword?.((password) => {
            if (password === secret[1]) resolve(pages(Number(secret[2])));
            else ask(2);
          }, reason);
        ask(1);
      } else reject(Object.assign(new Error('Invalid PDF'), { name: 'InvalidPDFException' }));
    });
  });
  return Object.assign(task, { promise });
}

export function createFakePdfLibraries(document: Document) {
  const log: FakePdfLog = { sources: [], drawn: [], cleaned: [], destroyed: 0, scripts: [] };
  class TextLayer {
    readonly textDivs: HTMLElement[] = [];
    constructor(private readonly options: { textContentSource: unknown; container: HTMLElement }) {}
    async render(): Promise<void> {
      const span = this.options.container.ownerDocument.createElement('span');
      span.textContent = String(this.options.textContentSource);
      this.options.container.append(span);
      this.textDivs.push(span);
    }
    cancel(): void {}
  }
  const api: PdfJsApi = {
    GlobalWorkerOptions: { workerSrc: '' },
    PasswordResponses: { INCORRECT_PASSWORD: 2 },
    getDocument: (source) => {
      log.sources.push(source);
      return loadingTask(new TextDecoder().decode(source['data'] as Uint8Array), log);
    },
    TextLayer,
  };
  const libraries = new ExternalLibraries({
    document,
    baseUrl: 'app:/vendor/',
    loadScript: async (url, options) => {
      log.scripts.push({ url, module: options?.module === true });
      (document.defaultView as Window & { pdfjsLib?: unknown }).pdfjsLib = api;
    },
  });
  return { libraries, api, log };
}

export function pdfBytes(text: string): ArrayBuffer {
  return new TextEncoder().encode(text).buffer as ArrayBuffer;
}
