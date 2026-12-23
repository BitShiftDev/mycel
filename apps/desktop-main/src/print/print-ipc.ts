import { t } from '@mycel/i18n';
import { PRINT_CHANNELS, type PrintJob } from '@mycel/core';
import path from 'node:path';

/** Eine geladene Druckseite; {@link close} gibt Fenster und Zwischendatei wieder frei. */
export interface PrintPage {
  toPdf(): Promise<Uint8Array>;
  /** Druckdialog des Systems; `false`, wenn der Nutzer abbricht. */
  print(): Promise<boolean>;
  close(): Promise<void>;
}

export interface PrintIpcOptions {
  readonly ipcMain: {
    handle(
      channel: string,
      listener: (event: { readonly sender: { readonly id: number } }, job?: unknown) => unknown,
    ): void;
  };
  readonly openPage: (html: string) => Promise<PrintPage>;
  /** Fragt nach dem Ziel; `null` bei Abbruch. */
  readonly choosePath: (senderId: number, fileName: string) => Promise<string | null>;
  readonly writeFile: (path: string, data: Uint8Array) => Promise<void>;
  readonly reveal: (path: string) => void;
}

/** Zeichen, die Windows in Dateinamen verbietet; ein Punkt am Ende ginge dort verloren. */
function fileNameFor(title: string): string {
  const name = title
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim();
  return `${name || t('print.defaultName')}.pdf`;
}

function jobFrom(value: unknown): PrintJob {
  const { title, html } = (value ?? {}) as Partial<Record<keyof PrintJob, unknown>>;
  if (typeof title !== 'string' || typeof html !== 'string')
    throw new Error(t('print.pageMissing'));
  return { title, html };
}

/** Speichert Notizen als PDF und druckt sie. Der Renderer erfährt vom Ziel nur den Dateinamen. */
export function registerPrintIpc(options: PrintIpcOptions): void {
  const { ipcMain, openPage, choosePath, writeFile, reveal } = options;
  let lastSaved: string | null = null;

  const withPage = async <T>(html: string, use: (page: PrintPage) => Promise<T>): Promise<T> => {
    const page = await openPage(html);
    try {
      return await use(page);
    } finally {
      await page.close();
    }
  };
  const handle = (
    channel: string,
    run: (senderId: number, value: unknown) => Promise<unknown>,
  ): void =>
    ipcMain.handle(channel, async ({ sender }, value) => {
      try {
        return await run(sender.id, value);
      } catch (error) {
        console.error(`Drucken gescheitert (${channel}):`, error);
        throw error;
      }
    });

  handle(PRINT_CHANNELS.savePdf, async (senderId, value) => {
    const { title, html } = jobFrom(value);
    const target = await choosePath(senderId, fileNameFor(title));
    if (target === null) return null;
    await writeFile(target, await withPage(html, (page) => page.toPdf()));
    lastSaved = target;
    return path.basename(target);
  });
  handle(PRINT_CHANNELS.print, (_senderId, value) =>
    withPage(jobFrom(value).html, (page) => page.print()),
  );
  handle(PRINT_CHANNELS.reveal, async () => {
    if (lastSaved !== null) reveal(lastSaved);
  });
}
