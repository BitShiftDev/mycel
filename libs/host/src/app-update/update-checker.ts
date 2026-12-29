import { t } from '@mycel/i18n';
import {
  compareVersions,
  isGitHubHostUrl,
  isUpdateCheckDue,
  parseReleaseList,
  parseUpdateState,
  parseVersion,
  pickAvailableUpdate,
  PROJECT_RELEASES_API,
  releaseFileUrl,
  selectUpdatePackage,
  UPDATE_MANIFEST_LIMIT,
  UPDATE_MANIFEST_NAME,
  UPDATE_SIGNATURE_LIMIT,
  UPDATE_SIGNATURE_NAME,
  UpdateRejected,
  type AvailableUpdate,
  type RejectedUpdate,
  type UpdateCandidate,
  type UpdateCheckError,
  type UpdateCheckState,
  type UpdatePackage,
} from '@mycel/core';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { readLimited } from '../http/read-limited';
import { readSignedManifest, type UpdateKey } from './update-signature';

/** `fetch` des Main-Prozesses, in Electron `net.fetch` (Proxy und Zertifikate von Chromium). */
export type UpdateFetch = (
  url: string,
  init: { method: 'GET'; headers: Record<string, string>; signal?: AbortSignal },
) => Promise<Response>;

const API_HEADERS = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'Mycel',
};

export const DOWNLOAD_HEADERS = { Accept: 'application/octet-stream', 'User-Agent': 'Mycel' };

/** 30 Releases sind wenige Kilobyte; mehr spricht nicht für die Antwort von GitHub. */
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

/** Was in `update-check.json` steht. */
interface StoredState {
  readonly version: 1;
  /** Fehlt, solange niemand den Schalter umgelegt hat; dann gilt die Voreinstellung. */
  readonly enabled?: boolean;
  readonly lastCheck: number | null;
  readonly available: AvailableUpdate | null;
  readonly rejected: RejectedUpdate | null;
  /** Höchste Version mit gültiger Signatur; ältere nimmt Mycel danach nicht mehr an. */
  readonly highestSeen: string | null;
  readonly notified: string | null;
  readonly error: UpdateCheckError | null;
}

const EMPTY: StoredState = {
  version: 1,
  lastCheck: null,
  available: null,
  rejected: null,
  highestSeen: null,
  notified: null,
  error: null,
};

export class CheckFailure extends Error {
  constructor(readonly detail: UpdateCheckError) {
    super(detail.code);
  }
}

/** Ein Paket, dessen Größe und Prüfsumme aus einer eben geprüften Update-Datei stammen. */
export interface VerifiedPackage extends UpdatePackage {
  readonly version: string;
  readonly tag: string;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Fragt GitHub; `net.fetch` folgt Umleitungen selbst, die Antwort muss trotzdem von dort kommen.
 * @throws CheckFailure
 */
export async function requestGitHub(
  fetch: UpdateFetch,
  url: string,
  headers: Record<string, string>,
  signal?: AbortSignal,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET', headers, ...(signal ? { signal } : {}) });
  } catch (error) {
    throw new CheckFailure({ code: 'network', message: messageOf(error) });
  }
  if (response.url && !isGitHubHostUrl(response.url)) {
    throw new CheckFailure({
      code: 'unexpected',
      message: t('updates.wrongHost', { host: new URL(response.url).hostname }),
    });
  }
  const remaining = response.headers.get('x-ratelimit-remaining');
  if (response.status === 429 || (response.status === 403 && remaining === '0')) {
    const reset = Number(response.headers.get('x-ratelimit-reset'));
    throw new CheckFailure({
      code: 'rate-limited',
      resetAt: Number.isFinite(reset) && reset > 0 ? reset * 1000 : null,
    });
  }
  if (!response.ok) throw new CheckFailure({ code: 'http', status: response.status });
  return response;
}

export interface UpdateCheckerOptions {
  /** `update-check.json` im Profil der App. */
  readonly filePath: string;
  readonly fetch: UpdateFetch;
  /** Version der laufenden App (`app.getVersion()`). */
  readonly currentVersion: string;
  /** Schlüssel, mit denen die Update-Datei signiert sein darf (`UPDATE_KEYS`). */
  readonly keys: readonly UpdateKey[];
  /** `process.platform` und `process.arch`. */
  readonly platform: string;
  readonly arch: string;
  /**
   * Ob die Abfrage beim Start an ist, solange niemand den Schalter umgelegt hat: in Paketen an, in
   * Entwicklungs- und Testläufen aus, damit `npm run dev`, E2E- und Smoke-Tests GitHub nicht
   * anfragen.
   */
  readonly enabledByDefault: boolean;
  /**
   * Name des Pakets für dieses System. Releases ohne diese Datei zählen dann nicht, etwa auf Android:
   * Nicht jede Version muss eine APK haben, und ein Hinweis ohne Paket führt ins Leere.
   */
  readonly packageName?: (version: string) => string;
  readonly now?: () => number;
}

/**
 * Sucht nach neuen Versionen von Mycel (Bauplan 9.2, Zeile 6). Fragt die öffentliche
 * Release-Liste des Projekts auf GitHub höchstens einmal am Tag ab und merkt sich das Ergebnis im
 * Profil, nicht im Vault, damit ein Neuladen des Fensters oder ein Neustart nicht erneut fragt.
 * Von einer neueren Version lädt es nur die signierte Update-Datei und prüft sie; auf eine Version
 * mit ungültiger Signatur weist Mycel nicht hin. Pakete lädt erst der `UpdateInstaller`.
 *
 * Das gemerkte Ergebnis ist nur zum Anzeigen: `update-check.json` kann jedes Programm mit den
 * Rechten des Nutzers ändern. Für eine Installation zählt nur {@link latestPackage}.
 */
export class UpdateChecker {
  private readonly now: () => number;
  private stored: StoredState | null = null;
  private loading: Promise<StoredState> | null = null;
  private running: Promise<UpdateCheckState> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  /** Ergebnis der letzten Abfrage in diesem Lauf; steht mit Absicht nie in der Datei. */
  private verified: VerifiedPackage | null = null;

  constructor(private readonly options: UpdateCheckerOptions) {
    this.now = options.now ?? Date.now;
  }

  async status(): Promise<UpdateCheckState> {
    return this.view(await this.load());
  }

  /**
   * Fragt GitHub, wenn `force` gesetzt ist oder die Abfrage fällig ist (eingeschaltet, letzte
   * Antwort mindestens einen Tag her); sonst bleibt es beim gemerkten Stand. Gleichzeitige Aufrufe
   * teilen sich eine Anfrage.
   */
  async check(force: boolean): Promise<UpdateCheckState> {
    const state = this.view(await this.load());
    if (!force && !isUpdateCheckDue(state, this.now())) return state;
    this.running ??= this.query().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /**
   * Fragt GitHub jetzt und liefert das Paket der neuesten Version für dieses System, wenn dessen
   * Update-Datei gültig signiert ist. Ein zurückgezogenes Release gibt es danach nicht mehr.
   */
  async latestPackage(): Promise<{
    readonly state: UpdateCheckState;
    readonly package: VerifiedPackage | null;
  }> {
    const state = await this.check(true);
    return { state, package: state.error ? null : this.verified };
  }

  async setEnabled(enabled: boolean): Promise<UpdateCheckState> {
    await this.load();
    this.stored = { ...(this.stored ?? EMPTY), enabled };
    await this.persist();
    return this.view(this.stored);
  }

  async markNotified(version: string): Promise<UpdateCheckState> {
    await this.load();
    this.stored = { ...(this.stored ?? EMPTY), notified: version };
    await this.persist();
    return this.view(this.stored);
  }

  private async query(): Promise<UpdateCheckState> {
    this.verified = null;
    try {
      const candidate = pickAvailableUpdate(this.options.currentVersion, await this.fetchList());
      const outcome = candidate
        ? await this.examine(candidate)
        : { available: null, rejected: null };
      this.stored = {
        ...(this.stored ?? EMPTY),
        lastCheck: this.now(),
        ...outcome,
        error: null,
      };
    } catch (error) {
      const detail =
        error instanceof CheckFailure
          ? error.detail
          : ({ code: 'unexpected', message: messageOf(error) } as const);
      // Ohne Netz zählt der Versuch nicht als Abfrage: GitHub hat nichts gesehen, und beim
      // nächsten Start soll Mycel es wieder versuchen. Jede Antwort von GitHub zählt dagegen,
      // damit eine Störung dort nicht bei jedem Start eine weitere Anfrage auslöst.
      const lastCheck = detail.code === 'network' ? (this.stored?.lastCheck ?? null) : this.now();
      this.stored = { ...(this.stored ?? EMPTY), lastCheck, error: detail };
    }
    await this.persist().catch((error: unknown) =>
      console.error('Stand der Suche nach neuen Versionen nicht gespeichert:', error),
    );
    return this.view(this.stored);
  }

  /**
   * Prüft die Update-Datei eines Release. Fehlt sie ganz, bleibt es beim Hinweis ohne Signatur; das
   * gilt für Versionen von vor der Einführung.
   */
  private async examine(
    candidate: UpdateCandidate,
  ): Promise<Pick<StoredState, 'available' | 'rejected'> & Partial<StoredState>> {
    const { assets, ...update } = candidate;
    const { version } = update;
    const hasManifest = assets.includes(UPDATE_MANIFEST_NAME);
    const hasSignature = assets.includes(UPDATE_SIGNATURE_NAME);
    if (!hasManifest && !hasSignature) {
      return { available: { ...update, signature: 'missing', size: null }, rejected: null };
    }
    let size: number | null = null;
    try {
      if (!hasManifest || !hasSignature) throw new UpdateRejected('incomplete');
      const manifest = readSignedManifest(
        await this.download(update.tag, UPDATE_MANIFEST_NAME, UPDATE_MANIFEST_LIMIT),
        await this.download(update.tag, UPDATE_SIGNATURE_NAME, UPDATE_SIGNATURE_LIMIT),
        this.options.keys,
      );
      const file = selectUpdatePackage(manifest, {
        current: this.options.currentVersion,
        highestSeen: this.stored?.highestSeen ?? null,
        release: version,
        platform: this.options.platform,
        arch: this.options.arch,
      });
      this.verified = { ...file, version, tag: update.tag };
      size = file.size;
    } catch (error) {
      if (!(error instanceof UpdateRejected)) throw error;
      if (error.reason !== 'platform') {
        return { available: null, rejected: { version, reason: error.reason } };
      }
      // Echt, nur ohne Paket für dieses System (macOS): Der Hinweis mit Link hilft weiter.
    }
    return {
      available: { ...update, signature: 'valid', size },
      rejected: null,
      highestSeen: version,
    };
  }

  /** Lädt eine der beiden kleinen Dateien; zu große gelten als nicht echt. */
  private async download(tag: string, name: string, limit: number): Promise<Uint8Array> {
    const response = await requestGitHub(
      this.options.fetch,
      releaseFileUrl(tag, name),
      DOWNLOAD_HEADERS,
    );
    const bytes = await this.read(response, limit);
    if (!bytes) throw new UpdateRejected('format');
    return bytes;
  }

  private async fetchList() {
    const response = await requestGitHub(this.options.fetch, PROJECT_RELEASES_API, API_HEADERS);
    const bytes = await this.read(response, MAX_RESPONSE_BYTES);
    if (!bytes)
      throw new CheckFailure({ code: 'unexpected', message: t('updates.responseTooLarge') });
    try {
      const releases = parseReleaseList(JSON.parse(new TextDecoder().decode(bytes)));
      const { packageName } = this.options;
      return packageName
        ? releases.filter(({ tag, assets }) => assets.includes(packageName(tag.replace(/^v/, ''))))
        : releases;
    } catch (error) {
      throw new CheckFailure({ code: 'unexpected', message: messageOf(error) });
    }
  }

  /** Bricht die Verbindung mitten im Körper ab, ist das ein Netzfehler wie ein gescheiterter Aufruf. */
  private async read(response: Response, limit: number): Promise<Uint8Array | null> {
    try {
      return await readLimited(response, limit);
    } catch (error) {
      throw new CheckFailure({ code: 'network', message: messageOf(error) });
    }
  }

  /**
   * Der Stand für den Renderer. Eine gemerkte Version, die nicht mehr neuer ist (man hat
   * inzwischen aktualisiert), fällt weg.
   */
  private view(stored: StoredState): UpdateCheckState {
    const current = this.options.currentVersion;
    const ifNewer = <T extends { readonly version: string }>(update: T | null): T | null =>
      update && compareVersions(update.version, current) > 0 ? update : null;
    return {
      current,
      enabled: stored.enabled ?? this.options.enabledByDefault,
      lastCheck: stored.lastCheck,
      available: ifNewer(stored.available),
      rejected: ifNewer(stored.rejected),
      notified: stored.notified,
      error: stored.error,
    };
  }

  /** Liest die Datei einmal; eine unlesbare zählt als leer und wird beim nächsten Schreiben ersetzt. */
  private load(): Promise<StoredState> {
    this.loading ??= (async () => {
      try {
        const raw = JSON.parse(await readFile(this.options.filePath, 'utf8')) as Record<
          string,
          unknown
        >;
        const parsed = parseUpdateState(raw);
        this.stored ??= {
          version: 1,
          ...(typeof raw['enabled'] === 'boolean' ? { enabled: raw['enabled'] } : {}),
          lastCheck: parsed.lastCheck,
          available: parsed.available,
          rejected: parsed.rejected,
          highestSeen:
            typeof raw['highestSeen'] === 'string' && parseVersion(raw['highestSeen'])
              ? raw['highestSeen']
              : null,
          notified: parsed.notified,
          error: parsed.error,
        };
      } catch {
        this.stored ??= EMPTY;
      }
      return this.stored;
    })();
    return this.loading.then(() => this.stored ?? EMPTY);
  }

  /** Schreibt über eine Hilfsdatei, damit ein Absturz keine halbe Datei zurücklässt. */
  private persist(): Promise<void> {
    const write = async (): Promise<void> => {
      const file = this.options.filePath;
      await mkdir(path.dirname(file), { recursive: true });
      const temporary = `${file}.tmp`;
      await writeFile(temporary, JSON.stringify(this.stored ?? EMPTY, null, 2), 'utf8');
      await rename(temporary, file);
    };
    const next = this.queue.then(write, write);
    this.queue = next.catch(() => undefined);
    return next;
  }
}
