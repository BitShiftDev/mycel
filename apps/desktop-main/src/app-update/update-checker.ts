import {
  compareVersions,
  isGitHubHostUrl,
  isUpdateCheckDue,
  parseReleaseList,
  parseUpdateState,
  pickAvailableUpdate,
  PROJECT_RELEASES_API,
  type AvailableUpdate,
  type UpdateCheckError,
  type UpdateState,
} from '@mycel/core';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** `fetch` des Main-Prozesses, in Electron `net.fetch` (Proxy und Zertifikate von Chromium). */
export type UpdateFetch = (
  url: string,
  init: { method: 'GET'; headers: Record<string, string> },
) => Promise<Response>;

const API_HEADERS = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'Mycel',
};

/** 30 Releases sind wenige Kilobyte; mehr spricht nicht für die Antwort von GitHub. */
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

/** Was in `update-check.json` steht. */
interface StoredState {
  readonly version: 1;
  /** Fehlt, solange niemand den Schalter umgelegt hat; dann gilt die Voreinstellung. */
  readonly enabled?: boolean;
  readonly lastCheck: number | null;
  readonly available: AvailableUpdate | null;
  readonly notified: string | null;
  readonly error: UpdateCheckError | null;
}

const EMPTY: StoredState = {
  version: 1,
  lastCheck: null,
  available: null,
  notified: null,
  error: null,
};

class CheckFailure extends Error {
  constructor(readonly detail: UpdateCheckError) {
    super(detail.code);
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface UpdateCheckerOptions {
  /** `update-check.json` im Profil der App. */
  readonly filePath: string;
  readonly fetch: UpdateFetch;
  /** Version der laufenden App (`app.getVersion()`). */
  readonly currentVersion: string;
  /**
   * Ob die Abfrage beim Start an ist, solange niemand den Schalter umgelegt hat: in Paketen an, in
   * Entwicklungs- und Testläufen aus, damit `npm run dev`, E2E- und Smoke-Tests GitHub nicht
   * anfragen.
   */
  readonly enabledByDefault: boolean;
  readonly now?: () => number;
}

/**
 * Sucht nach neuen Versionen von Mycel (Bauplan 9.2, Zeile 6). Fragt die öffentliche
 * Release-Liste des Projekts auf GitHub höchstens einmal am Tag ab und merkt sich das Ergebnis im
 * Profil, nicht im Vault, damit ein Neuladen des Fensters oder ein Neustart nicht erneut fragt.
 * Lädt nichts herunter; der Renderer zeigt nur einen Hinweis mit Link zur Seite des Release.
 */
export class UpdateChecker {
  private readonly now: () => number;
  private stored: StoredState | null = null;
  private loading: Promise<StoredState> | null = null;
  private running: Promise<UpdateState> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: UpdateCheckerOptions) {
    this.now = options.now ?? Date.now;
  }

  async status(): Promise<UpdateState> {
    return this.view(await this.load());
  }

  /**
   * Fragt GitHub, wenn `force` gesetzt ist oder die Abfrage fällig ist (eingeschaltet, letzte
   * Antwort mindestens einen Tag her); sonst bleibt es beim gemerkten Stand. Gleichzeitige Aufrufe
   * teilen sich eine Anfrage.
   */
  async check(force: boolean): Promise<UpdateState> {
    const state = this.view(await this.load());
    if (!force && !isUpdateCheckDue(state, this.now())) return state;
    this.running ??= this.query().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  async setEnabled(enabled: boolean): Promise<UpdateState> {
    await this.load();
    this.stored = { ...(this.stored ?? EMPTY), enabled };
    await this.persist();
    return this.view(this.stored);
  }

  async markNotified(version: string): Promise<UpdateState> {
    await this.load();
    this.stored = { ...(this.stored ?? EMPTY), notified: version };
    await this.persist();
    return this.view(this.stored);
  }

  private async query(): Promise<UpdateState> {
    try {
      const available = pickAvailableUpdate(this.options.currentVersion, await this.fetchList());
      this.stored = { ...(this.stored ?? EMPTY), lastCheck: this.now(), available, error: null };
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

  private async fetchList() {
    let response: Response;
    try {
      response = await this.options.fetch(PROJECT_RELEASES_API, {
        method: 'GET',
        headers: API_HEADERS,
      });
    } catch (error) {
      throw new CheckFailure({ code: 'network', message: messageOf(error) });
    }
    if (response.url && !isGitHubHostUrl(response.url)) {
      throw new CheckFailure({
        code: 'unexpected',
        message: `Antwort von ${new URL(response.url).hostname} statt von GitHub.`,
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
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
      throw new CheckFailure({ code: 'unexpected', message: 'Antwort ist zu groß.' });
    }
    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) {
      throw new CheckFailure({ code: 'unexpected', message: 'Antwort ist zu groß.' });
    }
    try {
      return parseReleaseList(JSON.parse(text));
    } catch (error) {
      throw new CheckFailure({ code: 'unexpected', message: messageOf(error) });
    }
  }

  /**
   * Der Stand für den Renderer. Eine gemerkte Version, die nicht mehr neuer ist (man hat
   * inzwischen aktualisiert), fällt weg.
   */
  private view(stored: StoredState): UpdateState {
    const current = this.options.currentVersion;
    const available =
      stored.available && compareVersions(stored.available.version, current) > 0
        ? stored.available
        : null;
    return {
      current,
      enabled: stored.enabled ?? this.options.enabledByDefault,
      lastCheck: stored.lastCheck,
      available,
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
