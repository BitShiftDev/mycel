import { PROJECT_REPOSITORY } from '../app-info/app-info';
import { parseUpdateInstallState, type UpdateInstallState } from './update-install';
import type { UpdateRejection } from './update-manifest';

/**
 * Hinweis auf neue Versionen von Mycel (Bauplan 9.2, Zeile 6): IPC-Vertrag, Vergleich von
 * Versionen und Auswahl des passenden Release aus der öffentlichen Release-Liste des Repos.
 *
 * Hängt eine signierte Update-Datei am Release (`update-manifest.ts`), muss sie gültig sein, sonst
 * weist Mycel nicht auf die Version hin. Laden und installieren (`update-install.ts`) lässt sich nur
 * eine signierte Version und nur auf Klick; sonst verlinkt der Hinweis die Seite des Release.
 *
 * Kein Kanal nimmt Adresse, Pfad oder Version an: Ein Plugin kann höchstens auslösen, was auch ein
 * Klick auslöst.
 */
export const UPDATE_CHANNELS = {
  /** Renderer → Main: liefert {@link UpdateState}, ohne GitHub anzufragen. */
  status: 'mycel:update:status',
  /**
   * Renderer → Main: {@link UpdateCheckRequest}, Antwort {@link UpdateState}. Ohne `force` fragt
   * der Main-Prozess nur, wenn die Abfrage eingeschaltet und die letzte einen Tag her ist.
   */
  check: 'mycel:update:check',
  /** Renderer → Main: `boolean`, schaltet die Abfrage beim Start ein oder aus. */
  setEnabled: 'mycel:update:set-enabled',
  /** Renderer → Main: Version, auf die der Hinweis schon hingewiesen hat. */
  markNotified: 'mycel:update:mark-notified',
  /** Renderer → Main: lädt und prüft die neueste Version. Antwortet sofort, siehe {@link changed}. */
  download: 'mycel:update:download',
  /** Renderer → Main: bricht den Download ab und löscht das Geladene. */
  cancelDownload: 'mycel:update:cancel-download',
  /** Renderer → Main: sichern, schließen, installieren, neu starten. */
  installNow: 'mycel:update:install-now',
  /** Renderer → Main: installieren, wenn man Mycel das nächste Mal beendet. */
  installOnQuit: 'mycel:update:install-on-quit',
  /**
   * Renderer → Main: Die Oberfläche steht. Damit gilt der Start als gelungen, und die Sicherung der
   * alten Version entfällt. Antwort: `UpdateOutcome` des letzten Beendens oder `null`.
   */
  started: 'mycel:update:started',
  /** Main → Renderer: neuer {@link UpdateState}, etwa Fortschritt beim Laden. */
  changed: 'mycel:update:changed',
} as const;

/** Höchstens eine Abfrage beim Start je Tag. */
export const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Liste der Releases; Entwürfe sieht man ohne Anmeldung nicht, Vorabversionen schon. */
export const PROJECT_RELEASES_API = `https://api.github.com/repos/${PROJECT_REPOSITORY}/releases?per_page=30`;

export interface UpdateCheckRequest {
  /** Auch abfragen, wenn die Abfrage aus ist oder heute schon lief („Jetzt suchen“). */
  readonly force: boolean;
}

/** Eine Version, die neuer ist als die laufende. */
export interface AvailableUpdate {
  /** Ohne führendes `v`, etwa `0.1.0-beta.2`. */
  readonly version: string;
  readonly tag: string;
  /** Seite des Release auf github.com; nur Seiten unter den Releases des Projekts. */
  readonly url: string;
  readonly prerelease: boolean;
  /**
   * `missing`: Am Release hängt keine Update-Datei; Mycel kann nicht sagen, ob es echt ist. Eine
   * ungültige Signatur steht nie hier, sondern in {@link UpdateState.rejected}.
   */
  readonly signature: 'valid' | 'missing';
  /** Größe des Pakets für dieses System in Bytes; `null` ohne ein solches Paket. */
  readonly size: number | null;
}

/** Ein passendes Release, dessen Update-Datei noch zu prüfen ist. */
export interface UpdateCandidate extends Omit<AvailableUpdate, 'signature' | 'size'> {
  /** Namen der Dateien am Release. */
  readonly assets: readonly string[];
}

/** Eine neuere Version, die die Prüfung nicht bestanden hat. */
export interface RejectedUpdate {
  readonly version: string;
  readonly reason: UpdateRejection;
}

export type UpdateCheckError =
  | { readonly code: 'rate-limited'; readonly resetAt: number | null }
  | { readonly code: 'network'; readonly message: string }
  | { readonly code: 'http'; readonly status: number }
  | { readonly code: 'unexpected'; readonly message: string };

export interface UpdateState {
  /** Version der laufenden App. */
  readonly current: string;
  /** Abfrage beim Start eingeschaltet. */
  readonly enabled: boolean;
  /** Zeitpunkt der letzten Antwort von GitHub (Millisekunden), `null` vor der ersten. */
  readonly lastCheck: number | null;
  /** Neueste passende Version über der laufenden, `null`, wenn Mycel aktuell ist. */
  readonly available: AvailableUpdate | null;
  /** Gesetzt statt `available`, wenn die neueste Version die Prüfung nicht bestanden hat. */
  readonly rejected: RejectedUpdate | null;
  /** Version, auf die der Hinweis zuletzt hingewiesen hat; jede neue Version nur einmal. */
  readonly notified: string | null;
  /** Fehler der letzten Abfrage, `null` nach Erfolg. */
  readonly error: UpdateCheckError | null;
  readonly install: UpdateInstallState;
}

/** Der Teil von {@link UpdateState}, den die Suche allein kennt. */
export type UpdateCheckState = Omit<UpdateState, 'install'>;

interface SemVer {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  /** Teile hinter `-`, etwa `['beta', 2]`; leer bei einer stabilen Version. */
  readonly pre: readonly (string | number)[];
}

const VERSION_PATTERN =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;

/** Liest eine Version nach Semantic Versioning 2.0, mit oder ohne `v` davor; sonst `null`. */
export function parseVersion(text: string): SemVer | null {
  const match = VERSION_PATTERN.exec(text.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4]
      ? match[4].split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part))
      : [],
  };
}

function compareParsed(a: SemVer, b: SemVer): number {
  const core = a.major - b.major || a.minor - b.minor || a.patch - b.patch;
  if (core !== 0) return Math.sign(core);
  // Eine Vorabversion liegt vor der stabilen Version mit denselben Zahlen.
  if (a.pre.length === 0 || b.pre.length === 0) return Math.sign(b.pre.length - a.pre.length);
  for (let index = 0; index < Math.max(a.pre.length, b.pre.length); index++) {
    const left = a.pre[index];
    const right = b.pre[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    if (left === right) continue;
    if (typeof left === 'number' && typeof right === 'number') return Math.sign(left - right);
    // Zahlen stehen vor Text, Text wird nach Zeichencodes verglichen.
    if (typeof left === 'number') return -1;
    if (typeof right === 'number') return 1;
    return left < right ? -1 : 1;
  }
  return 0;
}

/**
 * Vergleicht zwei Versionen nach Semantic Versioning: negativ, wenn `a` älter ist, positiv, wenn
 * neuer. Unlesbare Versionen gelten als älter als jede lesbare.
 */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return left ? 1 : right ? -1 : 0;
  return compareParsed(left, right);
}

export function isPrereleaseVersion(version: string): boolean {
  return (parseVersion(version)?.pre.length ?? 0) > 0;
}

/** Ein Eintrag der Release-Liste, auf das Nötige gekürzt. */
export interface ReleaseListEntry {
  readonly tag: string;
  readonly url: string;
  readonly prerelease: boolean;
  readonly draft: boolean;
  /** Namen der Dateien am Release. */
  readonly assets: readonly string[];
}

/**
 * Liest die Antwort von `GET /repos/{owner}/{repo}/releases`; Einträge, die nicht wie ein Release
 * aussehen, fallen weg.
 * @throws Error, wenn die Antwort keine Liste ist
 */
export function parseReleaseList(value: unknown): ReleaseListEntry[] {
  if (!Array.isArray(value)) throw new Error('Antwort ist keine Liste von Releases.');
  return value.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const record = entry as Record<string, unknown>;
    const tag = record['tag_name'];
    const url = record['html_url'];
    if (typeof tag !== 'string' || typeof url !== 'string') return [];
    const assets = Array.isArray(record['assets']) ? record['assets'] : [];
    return [
      {
        tag,
        url,
        prerelease: record['prerelease'] === true,
        draft: record['draft'] === true,
        assets: assets.flatMap((asset: unknown) => {
          const name = (asset as { name?: unknown } | null)?.name;
          return typeof name === 'string' ? [name] : [];
        }),
      },
    ];
  });
}

/**
 * Ob `url` die Seite eines Release dieses Projekts ist. Nur solche Adressen zeigt der Hinweis an;
 * eine manipulierte Antwort kann so auf keine andere Seite führen.
 */
export function isProjectReleasePage(url: string): boolean {
  try {
    const parsed = new URL(url);
    const prefix = `/${PROJECT_REPOSITORY}/releases/`.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'github.com' &&
      parsed.username === '' &&
      parsed.pathname.toLowerCase().startsWith(prefix) &&
      !parsed.pathname.includes('/../')
    );
  } catch {
    return false;
  }
}

/**
 * Die neueste Version über `current` aus der Release-Liste (Bauplan 9.2, Zeile 6). Entwürfe
 * zählen nie, Vorabversionen nur, solange die laufende Version selbst eine ist: Wer eine stabile
 * Version nutzt, soll nicht auf eine Beta hingewiesen werden. Tags, die keine Version sind, und
 * Seiten außerhalb der Releases des Projekts fallen weg.
 */
export function pickAvailableUpdate(
  current: string,
  releases: readonly ReleaseListEntry[],
): UpdateCandidate | null {
  const running = parseVersion(current);
  if (!running) return null;
  const withPrereleases = running.pre.length > 0;
  let best: { update: UpdateCandidate; version: SemVer } | null = null;
  for (const release of releases) {
    if (release.draft || !isProjectReleasePage(release.url)) continue;
    const version = parseVersion(release.tag);
    if (!version) continue;
    const prerelease = release.prerelease || version.pre.length > 0;
    if (prerelease && !withPrereleases) continue;
    if (compareParsed(version, running) <= 0) continue;
    if (best && compareParsed(version, best.version) <= 0) continue;
    best = {
      version,
      update: {
        version: release.tag.replace(/^v/, ''),
        tag: release.tag,
        url: release.url,
        prerelease,
        assets: release.assets,
      },
    };
  }
  return best?.update ?? null;
}

/**
 * Ob beim Start abgefragt werden soll: eingeschaltet und die letzte Antwort mindestens einen Tag
 * alt. Eine Uhr, die zurückgestellt wurde, zählt wie ein vergangener Tag.
 */
export function isUpdateCheckDue(
  state: Pick<UpdateState, 'enabled' | 'lastCheck'>,
  now: number,
): boolean {
  if (!state.enabled) return false;
  if (state.lastCheck === null) return true;
  return now - state.lastCheck >= UPDATE_CHECK_INTERVAL_MS || now < state.lastCheck;
}

/** Ob der Hinweis für diesen Stand erscheinen soll: neue Version, auf die er noch nicht hinwies. */
export function shouldNotifyUpdate(state: UpdateState): state is UpdateState & {
  readonly available: AvailableUpdate;
} {
  return state.available !== null && state.available.version !== state.notified;
}

/** Prüft eine Antwort des Main-Prozesses; Unlesbares wird zu „nichts bekannt“. */
export function parseUpdateState(value: unknown): UpdateState {
  const record = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const available = record['available'] as Record<string, unknown> | null | undefined;
  const update: AvailableUpdate | null =
    available &&
    typeof available['version'] === 'string' &&
    typeof available['tag'] === 'string' &&
    typeof available['url'] === 'string' &&
    isProjectReleasePage(available['url'])
      ? {
          version: available['version'],
          tag: available['tag'],
          url: available['url'],
          prerelease: available['prerelease'] === true,
          signature: available['signature'] === 'valid' ? 'valid' : 'missing',
          size: typeof available['size'] === 'number' ? available['size'] : null,
        }
      : null;
  const rejected = record['rejected'] as Record<string, unknown> | null | undefined;
  const error = record['error'] as Record<string, unknown> | null | undefined;
  return {
    current: typeof record['current'] === 'string' ? record['current'] : 'unbekannt',
    enabled: record['enabled'] === true,
    lastCheck: typeof record['lastCheck'] === 'number' ? record['lastCheck'] : null,
    available: update,
    rejected:
      rejected && typeof rejected['version'] === 'string' && typeof rejected['reason'] === 'string'
        ? { version: rejected['version'], reason: rejected['reason'] as UpdateRejection }
        : null,
    notified: typeof record['notified'] === 'string' ? record['notified'] : null,
    error: error && typeof error['code'] === 'string' ? (error as UpdateCheckError) : null,
    install: parseUpdateInstallState(record['install']),
  };
}

/** Ob Mycel die gefundene Version selbst laden kann; sonst bleibt der Link zum Release. */
export function canDownloadUpdate(state: UpdateState): state is UpdateState & {
  readonly available: AvailableUpdate & { readonly size: number };
} {
  return (
    state.install.phase === 'idle' &&
    state.available?.signature === 'valid' &&
    state.available.size !== null
  );
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())} Uhr`;
}

/** Klartext mit nächstem Schritt für den Tab „Über Mycel“. */
export function describeUpdateCheckError(error: UpdateCheckError): string {
  switch (error.code) {
    case 'rate-limited':
      return error.resetAt === null
        ? 'GitHub nimmt gerade keine Anfragen mehr an. Mycel versucht es beim nächsten Start wieder.'
        : `GitHub nimmt ohne Anmeldung 60 Anfragen je Stunde an, die sind aufgebraucht. Versuche es ab ${formatTime(error.resetAt)} noch einmal.`;
    case 'network':
      return `GitHub ist nicht erreichbar (${error.message}). Prüfe die Internetverbindung; Mycel versucht es beim nächsten Start wieder.`;
    case 'http':
      return `GitHub antwortete mit Status ${error.status}. Versuche es später noch einmal.`;
    case 'unexpected':
      return `Die Suche nach neuen Versionen ist fehlgeschlagen: ${error.message}`;
  }
}

/** Klartext zu einer abgelehnten Version für den Tab „Über Mycel“. */
export function describeRejectedUpdate(rejected: RejectedUpdate): string {
  return rejected.reason === 'downgrade'
    ? `GitHub bietet nur Version ${rejected.version} an, obwohl Mycel schon eine neuere kannte. Mycel übergeht sie und wartet auf die nächste.`
    : `Version ${rejected.version} auf GitHub ist nicht echt oder beschädigt. Installiere sie nicht.`;
}
