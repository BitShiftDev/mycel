import { APP_CHANNELS, type AppInfo } from '@mycel/core';

/** Der Teil von `ipcMain`, den die Brücke braucht. */
export interface AppInfoIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

/** Was der Main-Prozess über sich weiß; in Tests nachgebaut. */
export interface AppInfoSource {
  readonly name: string;
  readonly version: string;
  readonly versions: Readonly<Record<string, string | undefined>>;
  readonly platform: string;
  readonly arch: string;
  readonly systemVersion: string;
  readonly homeDir: string;
}

export function appInfoFrom(source: AppInfoSource): AppInfo {
  return {
    name: source.name,
    version: source.version,
    electron: source.versions['electron'] ?? '',
    chrome: source.versions['chrome'] ?? '',
    node: source.versions['node'] ?? '',
    platform: source.platform,
    arch: source.arch,
    osVersion: source.systemVersion,
    homeDir: source.homeDir,
  };
}

/**
 * Beantwortet `APP_CHANNELS.info` für „Über Mycel“ und Fehlerberichte (Bauplan 9.2, Zeilen 2 und
 * 5). Die Angaben ändern sich zur Laufzeit nicht und werden einmal berechnet.
 */
export function registerAppInfoIpc(options: { ipcMain: AppInfoIpcMain; info: AppInfo }): void {
  options.ipcMain.handle(APP_CHANNELS.info, () => options.info);
}
