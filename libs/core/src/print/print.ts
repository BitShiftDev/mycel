import type { IpcInvoke } from '../vault/ipc-vault-adapter';

/** Eine fertige Seite: vollständiges HTML und der Name, unter dem sie gespeichert wird. */
export interface PrintJob {
  readonly title: string;
  readonly html: string;
}

export const PRINT_CHANNELS = {
  savePdf: 'mycel:print:save-pdf',
  print: 'mycel:print:print',
  reveal: 'mycel:print:reveal',
} as const;

/** Drucken und PDF über den Main-Prozess; nur er kann Druckdialog und Dateien außerhalb öffnen. */
export class IpcPrinter {
  constructor(private readonly invoke: IpcInvoke) {}

  /** Fragt nach dem Ziel und speichert dort; `null`, wenn der Nutzer abbricht, sonst der Name. */
  savePdf(job: PrintJob): Promise<string | null> {
    return this.invoke(PRINT_CHANNELS.savePdf, job) as Promise<string | null>;
  }

  /** Öffnet den Druckdialog; `false`, wenn der Nutzer abbricht. */
  print(job: PrintJob): Promise<boolean> {
    return this.invoke(PRINT_CHANNELS.print, job) as Promise<boolean>;
  }

  /** Zeigt das zuletzt gespeicherte PDF im Dateimanager. */
  async reveal(): Promise<void> {
    await this.invoke(PRINT_CHANNELS.reveal);
  }
}
