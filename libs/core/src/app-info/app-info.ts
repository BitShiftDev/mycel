/**
 * IPC-Vertrag für Angaben über die laufende App (Bauplan 9.2, Zeilen 2 und 5): Version, Electron
 * und System für den Bereich „Über Mycel“ und für Fehlerberichte. Nur der Main-Prozess kennt die
 * Version aus `package.json` (`app.getVersion()`).
 */
export const APP_CHANNELS = {
  /** Renderer → Main: liefert {@link AppInfo}. */
  info: 'mycel:app:info',
} as const;

export interface AppInfo {
  readonly name: string;
  /** Version aus `package.json`, etwa `0.1.0-beta.1`. */
  readonly version: string;
  readonly electron: string;
  readonly chrome: string;
  readonly node: string;
  /** `process.platform`: `linux`, `win32`, `darwin` … */
  readonly platform: string;
  readonly arch: string;
  /** Version des Systems, unter macOS und Windows die Produktversion (`process.getSystemVersion`). */
  readonly osVersion: string;
  /**
   * Heimatordner des Nutzers. Steht nie im Bericht, sondern dient dazu, ihn aus Fehlermeldungen
   * zu entfernen.
   */
  readonly homeDir: string;
}

/** Repository auf GitHub; muss zu `repository` in `package.json` passen. */
export const PROJECT_REPOSITORY = 'BitShiftDev/mycel';

export const PROJECT_URL = `https://github.com/${PROJECT_REPOSITORY}`;

const PLATFORM_NAMES: Readonly<Record<string, string>> = {
  android: 'Android',
  darwin: 'macOS',
  win32: 'Windows',
  linux: 'Linux',
};

/** „macOS 15.2 (arm64)“, „Linux 6.8.0 (x64)“. */
export function describeSystem(info: Pick<AppInfo, 'platform' | 'osVersion' | 'arch'>): string {
  const name = PLATFORM_NAMES[info.platform] ?? info.platform;
  return `${name} ${info.osVersion} (${info.arch})`.replace(/\s+/g, ' ');
}

/** Prüft die Antwort des Main-Prozesses; fehlende Felder werden zu „unbekannt“. */
export function parseAppInfo(value: unknown): AppInfo {
  const record = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const text = (key: string) => {
    const field = record[key];
    return typeof field === 'string' && field !== '' ? field : 'unbekannt';
  };
  return {
    name: text('name'),
    version: text('version'),
    electron: text('electron'),
    chrome: text('chrome'),
    node: text('node'),
    platform: text('platform'),
    arch: text('arch'),
    osVersion: text('osVersion'),
    homeDir: typeof record['homeDir'] === 'string' ? record['homeDir'] : '',
  };
}
