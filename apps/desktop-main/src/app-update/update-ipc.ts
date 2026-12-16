import { UPDATE_CHANNELS } from '@mycel/core';
import type { UpdateChecker } from './update-checker';

/** Der Teil von `ipcMain`, den die Brücke braucht. */
export interface UpdateIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

/** Was der Renderer als Version nennen darf: kurz und ohne Steuerzeichen. */
function versionArgument(value: unknown): string {
  if (typeof value !== 'string' || value.length > 100 || !/^[0-9A-Za-z.+-]+$/.test(value)) {
    throw new Error(`Keine Version: ${String(value)}`);
  }
  return value;
}

/**
 * Beantwortet {@link UPDATE_CHANNELS} (Bauplan 9.2, Zeile 6). Der Renderer bestimmt nur, ob
 * gefragt wird, nie wohin: Die Adresse der Release-Liste steht in `@mycel/core` fest.
 */
export function registerUpdateIpc(options: {
  ipcMain: UpdateIpcMain;
  checker: UpdateChecker;
}): void {
  const { ipcMain, checker } = options;
  ipcMain.handle(UPDATE_CHANNELS.status, () => checker.status());
  ipcMain.handle(UPDATE_CHANNELS.check, (_event, value) => {
    const force =
      typeof value === 'object' && value !== null && (value as { force?: unknown }).force === true;
    return checker.check(force);
  });
  ipcMain.handle(UPDATE_CHANNELS.setEnabled, (_event, value) => {
    if (typeof value !== 'boolean') throw new Error('Angabe zum Einschalten fehlt.');
    return checker.setEnabled(value);
  });
  ipcMain.handle(UPDATE_CHANNELS.markNotified, (_event, value) =>
    checker.markNotified(versionArgument(value)),
  );
}
