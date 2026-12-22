import { PROJECT_URL } from '../app-info/app-info';

/**
 * Laden und Installieren einer neuen Version: Zustände und Texte. Die Arbeit macht der
 * Main-Prozess; der Renderer zeigt den Stand und schickt nur Klicks.
 */
export type UpdateInstallState =
  /** Diese Installation kann sich nicht selbst ersetzen; es bleibt beim Link zum Release. */
  | { readonly phase: 'unavailable' }
  /** `error`: Grund, aus dem der letzte Versuch scheiterte. */
  | { readonly phase: 'idle'; readonly error: UpdateInstallError | null }
  /** Release-Liste und Signatur werden vor dem Download noch einmal frisch geprüft. */
  | { readonly phase: 'checking' }
  | {
      readonly phase: 'downloading';
      readonly version: string;
      /** Bytes. */
      readonly received: number;
      readonly total: number;
    }
  /** Geladen und geprüft. */
  | {
      readonly phase: 'ready';
      readonly version: string;
      /** Mycel installiert die Version beim nächsten Beenden. */
      readonly onQuit: boolean;
      /** Nach dem Beenden arbeitet noch ein Installer, Mycel ist so lange zu (Windows). */
      readonly installsAfterExit: boolean;
    };

export type UpdateInstallError =
  /** Signatur, Größe oder Prüfsumme stimmt nicht. */
  | { readonly code: 'forged' }
  /** Die Suche direkt vor dem Download ist gescheitert; der Grund steht in `UpdateState.error`. */
  | { readonly code: 'check' }
  /** Das Release gibt es nicht mehr, oder es hat keine Update-Datei für dieses System. */
  | { readonly code: 'gone' }
  | { readonly code: 'network'; readonly message: string }
  | { readonly code: 'disk-full'; readonly needed: number }
  | { readonly code: 'not-writable'; readonly folder: string }
  /** Windows startet den Installer nicht, etwa wegen Smart App Control oder Virenschutz. */
  | { readonly code: 'blocked' }
  /** Der Installer lief, aber danach startet noch die alte Version. */
  | { readonly code: 'interrupted' }
  | { readonly code: 'unexpected'; readonly message: string };

/** Was beim letzten Beenden geschah; Mycel sagt es nach dem Neustart einmal. */
export type UpdateOutcome =
  | { readonly kind: 'updated'; readonly version: string }
  | {
      readonly kind: 'failed';
      readonly version: string;
      readonly error: UpdateInstallError;
    };

const ERROR_CODES: readonly UpdateInstallError['code'][] = [
  'forged',
  'check',
  'gone',
  'network',
  'disk-full',
  'not-writable',
  'blocked',
  'interrupted',
  'unexpected',
];

function recordOf(value: unknown): Record<string, unknown> {
  return (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
}

/** Liest einen Fehler aus IPC oder Profil; Unlesbares ergibt `null`. */
export function parseUpdateInstallError(value: unknown): UpdateInstallError | null {
  const record = recordOf(value);
  const code = ERROR_CODES.find((candidate) => candidate === record['code']);
  const text = (key: string) => (typeof record[key] === 'string' ? record[key] : 'unbekannt');
  switch (code) {
    case undefined:
      return null;
    case 'network':
    case 'unexpected':
      return { code, message: text('message') };
    case 'disk-full':
      return { code, needed: typeof record['needed'] === 'number' ? record['needed'] : 0 };
    case 'not-writable':
      return { code, folder: text('folder') };
    default:
      return { code };
  }
}

/** Prüft den Installationsstand aus dem Main-Prozess; Unlesbares wird zu „nicht möglich“. */
export function parseUpdateInstallState(value: unknown): UpdateInstallState {
  const record = recordOf(value);
  const { version, received, total } = record;
  switch (record['phase']) {
    case 'idle':
      return { phase: 'idle', error: parseUpdateInstallError(record['error']) };
    case 'checking':
      return { phase: 'checking' };
    case 'downloading':
      if (
        typeof version !== 'string' ||
        typeof received !== 'number' ||
        typeof total !== 'number'
      ) {
        break;
      }
      return { phase: 'downloading', version, received, total };
    case 'ready':
      if (typeof version !== 'string') break;
      return {
        phase: 'ready',
        version,
        onQuit: record['onQuit'] === true,
        installsAfterExit: record['installsAfterExit'] === true,
      };
  }
  return { phase: 'unavailable' };
}

/** Prüft die Meldung nach dem Neustart; Unlesbares ergibt `null`. */
export function parseUpdateOutcome(value: unknown): UpdateOutcome | null {
  const record = recordOf(value);
  const { version } = record;
  if (typeof version !== 'string') return null;
  if (record['kind'] === 'updated') return { kind: 'updated', version };
  const error = parseUpdateInstallError(record['error']);
  return record['kind'] === 'failed' && error ? { kind: 'failed', version, error } : null;
}

/** Größe eines Pakets, etwa `125 MB`. */
export function formatMegabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024 / 1024))} MB`;
}

/** Seite des Release zu einer installierten Version. */
export function releasePageUrl(version: string): string {
  return `${PROJECT_URL}/releases/tag/v${encodeURIComponent(version)}`;
}

/** Klartext mit nächstem Schritt; die laufende Version bleibt in jedem Fall unberührt. */
export function describeUpdateInstallError(error: UpdateInstallError): string {
  switch (error.code) {
    case 'forged':
      return 'Das Update ist nicht echt oder beschädigt und wurde nicht installiert.';
    case 'check':
      return 'Mycel konnte die neue Version vor dem Laden nicht prüfen.';
    case 'gone':
      return 'Die neue Version gibt es auf GitHub nicht mehr. Mycel wartet auf die nächste.';
    case 'network':
      return `Der Download ist abgebrochen (${error.message}). Prüfe die Internetverbindung und versuche es noch einmal.`;
    case 'disk-full':
      return `Für das Update fehlt Speicherplatz, gebraucht werden ${formatMegabytes(error.needed)}. Schaffe Platz und versuche es noch einmal.`;
    case 'not-writable':
      return `Mycel darf in den Ordner ${error.folder} nicht schreiben. Lade die neue Version von der Seite des Release.`;
    case 'blocked':
      return 'Windows hat den Installer nicht gestartet, etwa wegen Smart App Control oder eines Virenschutzes. Lade die neue Version von der Seite des Release.';
    case 'interrupted':
      return 'Der Installer ist nicht fertig geworden. Versuche es noch einmal oder lade die neue Version von der Seite des Release.';
    case 'unexpected':
      return `Das Update ist gescheitert: ${error.message}`;
  }
}
