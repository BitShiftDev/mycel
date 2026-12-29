import { t } from '@mycel/i18n';
import {
  UPDATE_CHANNELS,
  type UpdateCheckState,
  type UpdateInstallState,
  type UpdateOutcome,
  type UpdateState,
} from '@mycel/core';
import type { UpdateChecker } from './update-checker';

/** Der Teil von `ipcMain`, den die Brücke braucht. */
export interface UpdateIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

/** Was die Brücke vom Installieren braucht; `UpdateInstaller` auf dem Desktop. */
export interface UpdateInstallControl {
  state(): Promise<UpdateInstallState>;
  onChange(listener: () => void): void;
  start(): Promise<void>;
  cancel(): void;
  schedule(plan: 'install' | 'restart'): boolean;
  started(): Promise<UpdateOutcome | null>;
}

/** Was der Renderer als Version nennen darf: kurz und ohne Steuerzeichen. */
function versionArgument(value: unknown): string {
  if (typeof value !== 'string' || value.length > 100 || !/^[0-9A-Za-z.+-]+$/.test(value)) {
    throw new Error(t('updates.notAVersion', { value: String(value) }));
  }
  return value;
}

/**
 * Beantwortet {@link UPDATE_CHANNELS} (Bauplan 9.2, Zeile 6). Der Renderer bestimmt nur, ob
 * gefragt, geladen oder installiert wird, nie was: Die Adresse der Release-Liste steht in
 * `@mycel/core` fest, und das Paket wählt der Main-Prozess aus der signierten Update-Datei.
 */
export function registerUpdateIpc(options: {
  ipcMain: UpdateIpcMain;
  checker: UpdateChecker;
  /** `null`, wenn Mycel sich hier nicht selbst ersetzen kann; es bleibt beim Link zum Release. */
  installer: UpdateInstallControl | null;
  /** Schickt eine Nachricht an das Hauptfenster, wenn es eines gibt. */
  send: (channel: string, state: UpdateState) => void;
  /** Beendet die App wie ein Klick auf „Beenden“: Die Fenster sichern vorher. */
  quit: () => void;
}): void {
  const { ipcMain, checker, installer, send, quit } = options;
  const complete = async (state: Promise<UpdateCheckState>): Promise<UpdateState> => ({
    ...(await state),
    install: (await installer?.state()) ?? { phase: 'unavailable' },
  });
  const status = () => complete(checker.status());
  installer?.onChange(() => void status().then((state) => send(UPDATE_CHANNELS.changed, state)));

  ipcMain.handle(UPDATE_CHANNELS.status, status);
  ipcMain.handle(UPDATE_CHANNELS.check, (_event, value) => {
    const force =
      typeof value === 'object' && value !== null && (value as { force?: unknown }).force === true;
    return complete(checker.check(force));
  });
  ipcMain.handle(UPDATE_CHANNELS.setEnabled, (_event, value) => {
    if (typeof value !== 'boolean') throw new Error(t('updates.enabledMissing'));
    return complete(checker.setEnabled(value));
  });
  ipcMain.handle(UPDATE_CHANNELS.markNotified, (_event, value) =>
    complete(checker.markNotified(versionArgument(value))),
  );
  ipcMain.handle(UPDATE_CHANNELS.download, () => {
    void installer?.start();
    return status();
  });
  ipcMain.handle(UPDATE_CHANNELS.cancelDownload, () => {
    installer?.cancel();
    return status();
  });
  ipcMain.handle(UPDATE_CHANNELS.installOnQuit, () => {
    installer?.schedule('install');
    return status();
  });
  ipcMain.handle(UPDATE_CHANNELS.installNow, () => {
    // Erst nach der Antwort beenden, sonst bleibt der Aufruf im Renderer offen.
    if (installer?.schedule('restart')) setImmediate(quit);
    return status();
  });
  ipcMain.handle(UPDATE_CHANNELS.started, () => installer?.started() ?? null);
}
