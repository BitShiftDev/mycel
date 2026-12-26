import { t } from '@mycel/i18n';

/**
 * Brücke zu den Teilen des Main-Prozesses, die Plugins über `window.electron.remote` erreichen
 * (Bauplan 5, P5; Bauplan 6.2, Stufe 3). Electron selbst liefert `remote` nicht mehr mit.
 *
 * Anders als das frühere Modul gibt es keine Objekte des Main-Prozesses frei, sondern nur die
 * Aufrufe dieser Liste: Fenster steuern, Dialoge zeigen, Eckdaten der App lesen.
 */
export const REMOTE_CHANNELS = {
  /** `sendSync`: Die meisten Aufrufe erwarten sofort eine Antwort. */
  sync: 'mycel:remote:sync',
  /** `invoke`: Dialoge und Bildschirmfotos, die den Renderer nicht anhalten. */
  call: 'mycel:remote:call',
} as const;

export const REMOTE_METHODS = {
  window: [
    'isMaximized',
    'isMinimized',
    'isFullScreen',
    'isFocused',
    'isVisible',
    'isAlwaysOnTop',
    'getBounds',
    'getTitle',
    'minimize',
    'maximize',
    'unmaximize',
    'restore',
    'focus',
    'show',
    'hide',
    'setFullScreen',
    'setAlwaysOnTop',
    'setBounds',
  ],
  webContents: [
    'openDevTools',
    'closeDevTools',
    'toggleDevTools',
    'isDevToolsOpened',
    'showDefinitionForSelection',
    'getZoomFactor',
    'setZoomFactor',
  ],
  app: ['getName', 'getPath', 'getLocale', 'getAppPath'],
  dialog: ['showOpenDialogSync', 'showSaveDialogSync', 'showMessageBoxSync'],
  asyncDialog: ['showOpenDialog', 'showSaveDialog', 'showMessageBox'],
  /** Der Main-Prozess antwortet mit den Bytes eines PNG; ein `NativeImage` geht nicht über IPC. */
  asyncWebContents: ['capturePage'],
} as const;

export type RemoteTarget = keyof typeof REMOTE_METHODS;

/** Ob die Aufrufe eines Ziels über {@link REMOTE_CHANNELS.call} laufen statt synchron. */
export function isAsyncRemoteTarget(target: RemoteTarget): boolean {
  return target === 'asyncDialog' || target === 'asyncWebContents';
}

export interface RemoteCall {
  readonly target: RemoteTarget;
  readonly method: string;
  readonly args: readonly unknown[];
}

/** Antwort auf {@link REMOTE_CHANNELS.sync}; über `sendSync` gehen Fehler sonst verloren. */
export type RemoteReply =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: string };

/** Prüft einen Aufruf gegen die Liste; wirft bei allem, was nicht darin steht. */
export function parseRemoteCall(value: unknown): RemoteCall {
  const input = (value ?? {}) as Partial<Record<keyof RemoteCall, unknown>>;
  const { target, method, args } = input;
  if (typeof target !== 'string' || !Object.hasOwn(REMOTE_METHODS, target)) {
    throw new Error(t('internalErrors.unknownTarget', { target: String(target) }));
  }
  const allowed: readonly string[] = REMOTE_METHODS[target as RemoteTarget];
  if (typeof method !== 'string' || !allowed.includes(method)) {
    throw new Error(t('internalErrors.methodNotProvided', { target, method: String(method) }));
  }
  if (!Array.isArray(args)) throw new Error(t('internalErrors.argumentsMissing'));
  return { target: target as RemoteTarget, method, args };
}
