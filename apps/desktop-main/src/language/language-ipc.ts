import { isLanguageChoice, LANGUAGE_CHANNELS } from '@mycel/core';
import type { LanguageSetting } from './language-setting';

/** Der Teil von `ipcMain`, den die Brücke braucht. */
export interface LanguageIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

/** Beantwortet {@link LANGUAGE_CHANNELS}. */
export function registerLanguageIpc(options: {
  ipcMain: LanguageIpcMain;
  setting: Pick<LanguageSetting, 'state' | 'choose'>;
  /** Beendet Mycel wie ein Klick auf „Beenden“ und startet es danach neu. */
  restart: () => Promise<void>;
}): void {
  const { ipcMain, setting, restart } = options;
  ipcMain.handle(LANGUAGE_CHANNELS.status, () => setting.state());
  ipcMain.handle(LANGUAGE_CHANNELS.choose, (_event, value) => {
    if (!isLanguageChoice(value)) throw new Error(`Unbekannte Sprachwahl: ${String(value)}`);
    return setting.choose(value);
  });
  ipcMain.handle(LANGUAGE_CHANNELS.restart, () => restart());
}
