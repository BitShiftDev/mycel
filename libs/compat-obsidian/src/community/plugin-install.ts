import { t } from '@mycel/i18n';
import {
  describePluginReleaseError,
  formatGitHubRepo,
  parseGitHubRepo,
  type PluginReleaseError,
  type PluginReleaseResult,
} from '@mycel/api-v2';
import type { PluginManifest } from '../api/plugin';
import { COMPAT_API_VERSION, compareVersions } from '../api/version';
import { parseManifest } from '../loader/manifest';
import { analyzePluginSource, type PluginCapability } from './plugin-analysis';

/**
 * Holt Releases von GitHub; in Mycel über den Main-Prozess (`PLUGIN_RELEASE_CHANNELS`). Bekommt
 * nur `owner/repo`, nie eine Adresse.
 */
export interface PluginReleaseSource {
  fetch(repo: string, withCode: boolean): Promise<PluginReleaseResult>;
}

/** Was installiert ist, soweit die Prüfung es braucht. */
export interface InstalledPluginState {
  readonly version: string;
  /** `owner/repo`, wenn Mycel das Plugin selbst installiert hat. */
  readonly repo: string | null;
}

/** Ein geprüfter Release, bereit zum Schreiben. */
export interface PluginInstallPlan {
  readonly repo: string;
  readonly tag: string;
  readonly releaseUrl: string;
  readonly manifest: PluginManifest;
  readonly files: {
    readonly manifest: string;
    readonly main: string;
    readonly styles: string | null;
  };
  /** Hinweise der statischen Analyse zur neuen `main.js` (Bauplan 6.4). */
  readonly capabilities: readonly PluginCapability[];
  /** Ein Plugin mit derselben ID ist schon da: Installieren ersetzt es. */
  readonly existing: InstalledPluginState | null;
}

export type PreparedInstall =
  | { readonly ok: true; readonly plan: PluginInstallPlan }
  | { readonly ok: false; readonly message: string };

/**
 * Lädt den neuesten Release eines Repos und prüft ihn, bevor etwas geschrieben wird (Bauplan 9.2,
 * Zeile 4): Repo lesbar, Manifest gültig samt sicherer ID, Mindestversion erfüllt. Eine schon
 * installierte ID gilt als Aktualisierung.
 *
 * @param input `owner/repo` oder die Adresse des Repos, wie der Nutzer sie eingibt
 * @param installed was unter einer ID installiert ist, `null` für nichts
 */
export async function preparePluginInstall(
  source: PluginReleaseSource,
  input: string,
  installed: (id: string) => InstalledPluginState | null,
): Promise<PreparedInstall> {
  const repo = parseGitHubRepo(input);
  if (!repo) {
    return { ok: false, message: describePluginReleaseError({ code: 'invalid-repo', input }) };
  }
  const result = await source.fetch(formatGitHubRepo(repo), true);
  if (!result.ok) return { ok: false, message: describePluginReleaseError(result.error) };
  const { release } = result;
  if (release.main === null) {
    return {
      ok: false,
      message: describePluginReleaseError({
        code: 'asset-missing',
        repo: release.repo,
        tag: release.tag,
        asset: 'main.js',
      }),
    };
  }

  let manifest: PluginManifest;
  try {
    manifest = parseManifest(
      release.manifest,
      t('pluginLoading.manifestOf', { repo: release.repo }),
    );
  } catch (error) {
    return {
      ok: false,
      message: t('pluginLoading.invalidManifest', {
        tag: release.tag,
        reason: error instanceof Error ? error.message : String(error),
      }),
    };
  }
  if (compareVersions(manifest.minAppVersion, COMPAT_API_VERSION) > 0) {
    return {
      ok: false,
      message: t('pluginLoading.needsNewerApi', {
        name: manifest.name,
        version: manifest.version,
        needed: manifest.minAppVersion,
        provided: COMPAT_API_VERSION,
      }),
    };
  }

  return {
    ok: true,
    plan: {
      repo: release.repo,
      tag: release.tag,
      releaseUrl: release.url,
      manifest,
      files: { manifest: release.manifest, main: release.main, styles: release.styles },
      capabilities: analyzePluginSource(release.main),
      existing: installed(manifest.id),
    },
  };
}

/** Eine neuere Version auf GitHub. */
export interface PluginUpdate {
  readonly version: string;
  readonly repo: string;
}

/** Ergebnis der Suche nach Updates je Plugin-ID. */
export type PluginUpdateCheck =
  | { readonly state: 'current' }
  | { readonly state: 'available'; readonly update: PluginUpdate }
  | {
      readonly state: 'failed';
      /** Art des Fehlers beim Abruf; `invalid-manifest`, wenn das Manifest nicht lesbar ist. */
      readonly code: PluginReleaseError['code'] | 'invalid-manifest';
      readonly message: string;
    };

/**
 * Vergleicht die Version im Manifest des neuesten Release mit der installierten. Lädt nur
 * `manifest.json`; der Download zählt nicht gegen die Grenze der GitHub-API, die Abfrage des
 * Release schon (eine je Plugin).
 */
export async function checkPluginUpdate(
  source: PluginReleaseSource,
  repo: string,
  installedVersion: string,
): Promise<PluginUpdateCheck> {
  const result = await source.fetch(repo, false);
  if (!result.ok) {
    return {
      state: 'failed',
      code: result.error.code,
      message: describePluginReleaseError(result.error),
    };
  }
  try {
    const manifest = parseManifest(
      result.release.manifest,
      t('pluginLoading.manifestOf', { repo }),
    );
    return compareVersions(manifest.version, installedVersion) > 0
      ? { state: 'available', update: { version: manifest.version, repo: result.release.repo } }
      : { state: 'current' };
  } catch (error) {
    return {
      state: 'failed',
      code: 'invalid-manifest',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
