import { SYNC_OFFLINE, type GitHubDeviceCode } from '@mycel/core';
import type { MainFetch } from '../http/http-ipc';
import type { SecretStore } from '../secrets/secret-store';
import type { GitHubApp } from './github-app';

const DEVICE_CODE_URL = 'https://github.com/login/device/code';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';

/** Unter diesem Namen liegt die Anmeldung in ihrer eigenen Datei. */
const STORE_SCOPE = 'github.com';
const STORE_ID = 'login';

/** So lange vor dem Ablauf holt Mycel ein neues Token. */
const RENEW_BEFORE_MS = 10 * 60_000;

const SIGN_IN_AGAIN =
  'Deine Anmeldung bei GitHub fehlt oder ist abgelaufen. Melde dich unter „Einstellungen → ' +
  'Synchronisierung“ neu an.';

interface Tokens {
  readonly access: string;
  /** Ablauf in Millisekunden; `null`, wenn das Token nicht abläuft. */
  readonly expiresAt: number | null;
  readonly refresh: string | null;
}

interface PendingLogin {
  readonly deviceCode: string;
  readonly intervalMs: number;
  readonly expiresAt: number;
  readonly abort: AbortController;
}

export interface GitHubLoginOptions {
  readonly app: GitHubApp | null;
  readonly fetch: MainFetch;
  /** Eigene Datei, nicht die der Plugins: Deren Speicher liest der Renderer. */
  readonly store: Pick<SecretStore, 'load' | 'set'>;
  readonly now?: () => number;
  readonly wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
    if (signal.aborted) done();
  });
}

/**
 * Anmeldung bei GitHub im Browser (Device Flow einer GitHub App). Das Token verlässt den
 * Main-Prozess nur in Richtung Git. Ohne Schlüsselbund gilt es bis zum Beenden von Mycel.
 */
export class GitHubLogin {
  private readonly now: () => number;
  private readonly wait: (ms: number, signal: AbortSignal) => Promise<void>;
  /** `undefined`, solange die Datei noch nicht gelesen ist. */
  private tokens: Tokens | null | undefined;
  private pending: PendingLogin | null = null;
  private renewing: Promise<string> | null = null;

  constructor(private readonly options: GitHubLoginOptions) {
    this.now = options.now ?? Date.now;
    this.wait = options.wait ?? pause;
  }

  get isAvailable(): boolean {
    return this.options.app !== null;
  }

  /** Hier gibt der Nutzer der App einzelne Repositorys frei. */
  get grantUrl(): string {
    return `https://github.com/apps/${this.options.app?.slug ?? ''}/installations/new`;
  }

  async isSignedIn(): Promise<boolean> {
    return (await this.load()) !== null;
  }

  async start(): Promise<GitHubDeviceCode> {
    this.cancel();
    const answer = await this.post(DEVICE_CODE_URL, {});
    const { device_code: deviceCode, user_code: userCode, verification_uri: url } = answer;
    if (
      typeof deviceCode !== 'string' ||
      typeof userCode !== 'string' ||
      typeof url !== 'string' ||
      !url.startsWith('https://github.com/')
    ) {
      throw this.failure(answer);
    }
    const seconds = (value: unknown, fallback: number) =>
      (typeof value === 'number' ? value : fallback) * 1000;
    this.pending = {
      deviceCode,
      intervalMs: seconds(answer['interval'], 5),
      expiresAt: this.now() + seconds(answer['expires_in'], 900),
      abort: new AbortController(),
    };
    return { userCode, verificationUrl: url };
  }

  async finish(): Promise<boolean> {
    const { pending } = this;
    if (!pending) return false;
    const { signal } = pending.abort;
    let { intervalMs } = pending;
    try {
      while (this.now() < pending.expiresAt) {
        await this.wait(intervalMs, signal);
        if (signal.aborted) return false;
        let answer: Record<string, unknown>;
        try {
          answer = await this.post(TOKEN_URL, {
            device_code: pending.deviceCode,
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          });
        } catch (error) {
          // Kurz ohne Netz: Der Code gilt weiter.
          console.warn('GitHub gerade nicht erreichbar, Mycel fragt weiter:', error);
          continue;
        }
        if (signal.aborted) return false;
        if (typeof answer['access_token'] === 'string') {
          await this.keep(answer);
          return true;
        }
        switch (answer['error']) {
          case 'authorization_pending':
            break;
          case 'slow_down':
            intervalMs += 5000;
            break;
          case 'access_denied':
            throw new Error('Du hast die Anmeldung auf GitHub abgebrochen.');
          case 'expired_token':
            throw new Error('Der Code ist abgelaufen. Fordere einen neuen an.');
          default:
            throw this.failure(answer);
        }
      }
      throw new Error('Der Code ist abgelaufen. Fordere einen neuen an.');
    } finally {
      if (this.pending === pending) this.pending = null;
    }
  }

  cancel(): void {
    this.pending?.abort.abort();
    this.pending = null;
  }

  async logout(): Promise<void> {
    this.cancel();
    this.tokens = null;
    await this.options.store.set({ vault: STORE_SCOPE, id: STORE_ID, value: null });
  }

  /** Ein gültiges Token, notfalls ein frisches. */
  async token(): Promise<string> {
    const tokens = await this.load();
    if (!tokens) throw new Error(SIGN_IN_AGAIN);
    if (tokens.expiresAt === null || tokens.expiresAt - this.now() > RENEW_BEFORE_MS) {
      return tokens.access;
    }
    // Ein Refresh-Token gilt nur einmal; zwei Anfragen zugleich machten die Anmeldung ungültig.
    this.renewing ??= this.renew(tokens).finally(() => (this.renewing = null));
    return this.renewing;
  }

  private async renew(tokens: Tokens): Promise<string> {
    if (tokens.refresh !== null) {
      const answer = await this.post(TOKEN_URL, {
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh,
      });
      // Inzwischen abgemeldet: Das neue Token darf die Anmeldung nicht zurückbringen.
      if (this.tokens !== tokens) throw new Error(SIGN_IN_AGAIN);
      if (typeof answer['access_token'] === 'string') return this.keep(answer);
      if (answer['error'] !== 'bad_refresh_token') throw this.failure(answer);
    }
    await this.logout();
    throw new Error(SIGN_IN_AGAIN);
  }

  private async keep(answer: Record<string, unknown>): Promise<string> {
    const { access_token: access, expires_in: expiresIn, refresh_token: refresh } = answer;
    const tokens: Tokens = {
      access: access as string,
      expiresAt: typeof expiresIn === 'number' ? this.now() + expiresIn * 1000 : null,
      refresh: typeof refresh === 'string' ? refresh : null,
    };
    this.tokens = tokens;
    await this.options.store.set({
      vault: STORE_SCOPE,
      id: STORE_ID,
      value: JSON.stringify(tokens),
    });
    return tokens.access;
  }

  private async load(): Promise<Tokens | null> {
    if (this.tokens !== undefined) return this.tokens;
    const { secrets } = await this.options.store.load(STORE_SCOPE);
    // Während des Lesens kann sich der Nutzer schon angemeldet haben.
    if (this.tokens !== undefined) return this.tokens;
    const text = secrets[STORE_ID];
    this.tokens = text === undefined ? null : (JSON.parse(text) as Tokens);
    return this.tokens;
  }

  private async post(
    url: string,
    fields: Readonly<Record<string, string>>,
  ): Promise<Record<string, unknown>> {
    const { app } = this.options;
    if (!app) throw new Error('Diese Fassung von Mycel kann sich nicht bei GitHub anmelden.');
    let response: Response;
    try {
      response = await this.options.fetch(url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ client_id: app.clientId, ...fields }).toString(),
      });
    } catch (error) {
      throw new Error(SYNC_OFFLINE, { cause: error });
    }
    const answer: unknown = await response.json().catch(() => null);
    if (typeof answer === 'object' && answer !== null) return answer as Record<string, unknown>;
    throw new Error(`GitHub antwortet gerade nicht richtig (Status ${response.status}).`);
  }

  private failure(answer: Record<string, unknown>): Error {
    const reason = answer['error_description'] ?? answer['error'] ?? 'unbekannter Fehler';
    return new Error(`Die Anmeldung bei GitHub ist gescheitert: ${String(reason)}`);
  }
}

/**
 * Gibt Git das Token für github.com, über die Umgebung statt über Argumente oder eine Datei. Das
 * leere `helper` davor schaltet für diese Adresse andere Anmeldehilfen ab.
 */
export function gitHubEnvironment(
  token: string,
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const start = Number.parseInt(env['GIT_CONFIG_COUNT'] ?? '', 10) || 0;
  const key = 'credential.https://github.com.helper';
  const helper =
    '!f() { if test "$1" = get; then ' +
    'printf "username=x-access-token\\npassword=%s\\n" "$MYCEL_GITHUB_TOKEN"; fi; }; f';
  return {
    MYCEL_GITHUB_TOKEN: token,
    GIT_CONFIG_COUNT: String(start + 2),
    [`GIT_CONFIG_KEY_${start}`]: key,
    [`GIT_CONFIG_VALUE_${start}`]: '',
    [`GIT_CONFIG_KEY_${start + 1}`]: key,
    [`GIT_CONFIG_VALUE_${start + 1}`]: helper,
  };
}
