/**
 * Verbindung der Oberfläche zu allem dahinter. Auf dem Desktop ist das `ipcRenderer` von Electron,
 * auf dem Handy läuft der Unterbau in derselben Seite und stellt sich unter {@link MOBILE_HOST_KEY}
 * bereit. Die Kanäle sind auf beiden dieselben.
 */
export interface HostIpc {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  send(channel: string, ...args: unknown[]): void;
  on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): unknown;
  removeListener(channel: string, listener: (event: unknown, ...args: unknown[]) => void): unknown;
}

/** Name in `globalThis`, unter dem `apps/android` sich vor der Oberfläche einträgt. */
export const MOBILE_HOST_KEY = 'mycelHost';

export interface MobileHost {
  readonly ipcRenderer: HostIpc;
  /** Bereitet den Unterbau vor; liefert das Kürzel der Sprache, in der die Oberfläche startet. */
  start(): Promise<string>;
}

export const MOBILE_CHANNELS = {
  /** Main → Renderer: Das System kann die App jederzeit beenden; offene Texte jetzt sichern. */
  pause: 'mycel:mobile:pause',
  /** Main → Renderer: wieder im Vordergrund. */
  resume: 'mycel:mobile:resume',
  /** Main → Renderer: Zurück-Taste oder Zurück-Geste. */
  back: 'mycel:mobile:back',
  /** Main → Renderer: Die Bildschirmtastatur ist auf- oder zugegangen (`true`, `false`). */
  keyboard: 'mycel:mobile:keyboard',
  /** Renderer → Main: Es gab nichts zurückzunehmen, Mycel geht in den Hintergrund. */
  leave: 'mycel:mobile:leave',
  /** Renderer → Main: öffnet eine Webadresse im Browser. */
  openUrl: 'mycel:mobile:open-url',
} as const;

function isMobileHost(value: unknown): value is MobileHost {
  return typeof value === 'object' && value !== null && 'ipcRenderer' in value;
}

/** Der Unterbau des Handys; `null` auf dem Desktop. */
export function mobileHost(scope: object = globalThis): MobileHost | null {
  const host = (scope as Record<string, unknown>)[MOBILE_HOST_KEY];
  return isMobileHost(host) ? host : null;
}

export type DeviceKind = 'desktop' | 'tablet' | 'phone';

/** Dieselbe Grenze wie `sw600dp` bei Android. */
const TABLET_MIN_PX = 600;

/** Womit der Nutzer arbeitet. Die kurze Seite zählt: Ein quer gehaltenes Handy bleibt ein Handy. */
export function deviceKind(scope: object = globalThis): DeviceKind {
  if (!mobileHost(scope)) return 'desktop';
  const { screen } = scope as { screen?: { readonly width: number; readonly height: number } };
  return screen && Math.min(screen.width, screen.height) >= TABLET_MIN_PX ? 'tablet' : 'phone';
}

/**
 * Die Verbindung, die es hier gibt: das Handy oder Electron über dessen natives `require`, am
 * Bundler vorbei (Bauplan 4.1, Regel 6). `null` im Browser und in Unit-Tests.
 */
export function hostIpc(scope: object = globalThis): HostIpc | null {
  const mobile = mobileHost(scope);
  if (mobile) return mobile.ipcRenderer;
  const { require: nodeRequire } = scope as { require?: (id: string) => unknown };
  if (typeof nodeRequire !== 'function') return null;
  return (nodeRequire('electron') as { ipcRenderer?: HostIpc }).ipcRenderer ?? null;
}
