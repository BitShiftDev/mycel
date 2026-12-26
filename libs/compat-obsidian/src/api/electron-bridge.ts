import {
  REMOTE_CHANNELS,
  REMOTE_METHODS,
  type RemoteReply,
  type RemoteTarget,
} from '@mycel/api-v2';
import { COMPAT_API_VERSION } from './version';

/** Der Teil des nativen Moduls `electron` im Renderer, den die Brücke braucht. */
interface NativeElectron {
  readonly ipcRenderer?: {
    sendSync(channel: string, ...args: unknown[]): unknown;
    invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  };
  readonly shell?: unknown;
  readonly clipboard?: unknown;
  readonly nativeImage?: { createFromBuffer(png: Uint8Array): unknown };
}

type Methods = Record<string, (...args: unknown[]) => unknown>;

const bridges = new WeakMap<object, object>();

/** Fenster-Objekte der Brücke; Plugins reichen sie an Dialoge weiter, das geht nicht über IPC. */
const remoteWindows = new WeakSet<object>();

/**
 * `electron`, wie Plugins es erwarten (Bauplan 6.2, Stufe 3): das echte Modul des Renderers und
 * dazu `remote`, das Electron nicht mehr mitliefert. `remote` kennt nur die Aufrufe aus
 * `REMOTE_METHODS`; Ereignisse der Fenster kommen nicht an.
 *
 * Ohne `ipcRenderer`, etwa in Unit-Tests, bleibt das Modul, wie es ist.
 */
export function electronBridge(native: unknown): unknown {
  const electron = native as NativeElectron | null | undefined;
  if (typeof electron !== 'object' || !electron?.ipcRenderer) return native;
  let bridge = bridges.get(electron);
  if (!bridge) {
    bridge = withRemote(electron);
    bridges.set(electron, bridge);
  }
  return bridge;
}

/**
 * Eine Kopie des Moduls mit `remote`. Alle Namen sind eigene Eigenschaften: Gebündelte Plugins
 * bauen aus dem Modul `electron` einen Namensraum und lesen dabei jede Eigenschaft mit
 * `getOwnPropertyDescriptor`; geerbte ließen sie schon beim Laden scheitern.
 */
function withRemote(electron: NativeElectron): object {
  const bridge = {};
  for (const name in electron) {
    Object.defineProperty(bridge, name, {
      enumerable: true,
      configurable: true,
      get: () => (electron as Record<string, unknown>)[name],
    });
  }
  return Object.defineProperty(bridge, 'remote', {
    enumerable: true,
    configurable: true,
    value: createRemote(electron),
  });
}

/**
 * `window.electron`, wie Obsidian es setzt; ohne natives `electron` bleibt der Name frei. Ein
 * vorhandener Wert wird nicht überschrieben.
 */
export function installElectronGlobal(win: object, nativeRequire: (id: string) => unknown): void {
  bridgeWindowRequire(win);
  if ('electron' in win) return;
  let native: unknown;
  try {
    native = nativeRequire('electron');
  } catch {
    return;
  }
  const bridge = electronBridge(native);
  if (bridge === native) return;
  Object.defineProperty(win, 'electron', { value: bridge, configurable: true, writable: true });
}

/**
 * Manche Plugins holen `electron` nicht über ihr `require`, sondern über `window.require` (Reminder,
 * Smart Connections); auch dort gehört `remote` dazu. Alles andere geht unverändert durch.
 */
function bridgeWindowRequire(win: object): void {
  const { require } = win as { require?: unknown };
  if (typeof require !== 'function' || bridgedRequires.has(require)) return;
  const bridged = new Proxy(require, {
    apply: (target, self, args: unknown[]) => {
      const result: unknown = Reflect.apply(target, self, args);
      return args[0] === 'electron' ? electronBridge(result) : result;
    },
  });
  bridgedRequires.add(bridged);
  Object.defineProperty(win, 'require', { value: bridged, configurable: true, writable: true });
}

const bridgedRequires = new WeakSet<object>();

function createRemote(electron: NativeElectron): object {
  const ipc = electron.ipcRenderer!;
  const methodsOf = (target: RemoteTarget, send: (method: string, args: unknown[]) => unknown) =>
    Object.fromEntries(
      REMOTE_METHODS[target].map((method) => [
        method,
        (...args: unknown[]) => send(method, args.filter(isNotRemoteWindow)),
      ]),
    ) as Methods;

  const sync = (target: RemoteTarget) =>
    methodsOf(target, (method, args) => {
      const reply = ipc.sendSync(REMOTE_CHANNELS.sync, { target, method, args }) as RemoteReply;
      if (!reply.ok) throw new Error(reply.error);
      return reply.value;
    });

  const webContents: Methods = {
    ...sync('webContents'),
    // Excalidraw fotografiert damit die Zeichenfläche. Über IPC kommen nur die Bytes des Bildes.
    capturePage: async (area) => {
      const png = await ipc.invoke(REMOTE_CHANNELS.call, {
        target: 'asyncWebContents',
        method: 'capturePage',
        args: area === undefined ? [] : [area],
      });
      return electron.nativeImage!.createFromBuffer(png as Uint8Array);
    },
  };
  const currentWindow: Methods & { webContents?: Methods } = withoutEvents(sync('window'));
  currentWindow.webContents = webContents;
  remoteWindows.add(currentWindow);

  const app = sync('app');
  // Plugins lesen hier die Version der App, gegen die sie laufen.
  app['getVersion'] = () => COMPAT_API_VERSION;

  const dialog = {
    ...sync('dialog'),
    ...methodsOf('asyncDialog', (method, args) =>
      ipc.invoke(REMOTE_CHANNELS.call, { target: 'asyncDialog', method, args }),
    ),
  };

  return {
    app,
    dialog,
    shell: electron.shell,
    clipboard: electron.clipboard,
    getCurrentWindow: () => currentWindow,
    getCurrentWebContents: () => webContents,
  };
}

function isNotRemoteWindow(value: unknown): boolean {
  return typeof value !== 'object' || value === null || !remoteWindows.has(value);
}

/** Nimmt Anmeldungen für Ereignisse an, damit Plugins daran nicht scheitern; ausgelöst wird nie. */
function withoutEvents(target: Methods): Methods {
  for (const name of ['on', 'once', 'off', 'addListener', 'removeListener', 'removeAllListeners']) {
    target[name] = () => target;
  }
  return target;
}
