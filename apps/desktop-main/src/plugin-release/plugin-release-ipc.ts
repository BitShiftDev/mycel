import {
  formatGitHubRepo,
  isGitHubHostUrl,
  isReleaseAssetUrl,
  parsePluginReleaseRequest,
  parseReleaseInfo,
  PLUGIN_ASSET_LIMITS,
  PLUGIN_RELEASE_CHANNELS,
  repoOfReleasePage,
  type GitHubRepo,
  type PluginAssetName,
  type PluginReleaseError,
  type PluginReleaseResult,
  type ReleaseInfo,
} from '@mycel/core';

/** Der Teil von `ipcMain`, den die Brücke braucht. */
export interface PluginReleaseIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

/** `fetch` des Main-Prozesses, in Electron `net.fetch` (Proxy und Zertifikate von Chromium). */
export type ReleaseFetch = (
  url: string,
  init: { method: 'GET'; headers: Record<string, string> },
) => Promise<Response>;

const API_HEADERS = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'Mycel',
};

const DOWNLOAD_HEADERS = { Accept: 'application/octet-stream', 'User-Agent': 'Mycel' };

/** Fehler, der als {@link PluginReleaseError} zurückgeht. */
class ReleaseFailure extends Error {
  constructor(readonly detail: PluginReleaseError) {
    super(detail.code);
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Fragt an und prüft, dass die Antwort von GitHub kam. `net.fetch` folgt Umleitungen selbst; GitHub
 * leitet Downloads auf eigene Server um. Kommt die Antwort trotzdem von woanders, wird sie
 * verworfen.
 */
async function request(
  fetch: ReleaseFetch,
  url: string,
  headers: Record<string, string>,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET', headers });
  } catch (error) {
    throw new ReleaseFailure({ code: 'network', message: messageOf(error) });
  }
  if (response.url && !isGitHubHostUrl(response.url)) {
    throw new ReleaseFailure({
      code: 'unexpected',
      message: `Antwort von ${new URL(response.url).hostname} statt von GitHub.`,
    });
  }
  const remaining = response.headers.get('x-ratelimit-remaining');
  if (response.status === 429 || (response.status === 403 && remaining === '0')) {
    const reset = Number(response.headers.get('x-ratelimit-reset'));
    throw new ReleaseFailure({
      code: 'rate-limited',
      resetAt: Number.isFinite(reset) && reset > 0 ? reset * 1000 : null,
    });
  }
  return response;
}

/** Liest den Körper höchstens bis zur Grenze; was darüber geht, bricht ab. */
async function readLimited(
  response: Response,
  asset: PluginAssetName,
  limit: number,
): Promise<Uint8Array> {
  const tooLarge = () => new ReleaseFailure({ code: 'too-large', asset, limit });
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw tooLarge();
  const reader = response.body?.getReader();
  if (!reader) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > limit) throw tooLarge();
    return bytes;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function latestRelease(fetch: ReleaseFetch, repo: GitHubRepo): Promise<ReleaseInfo> {
  const base = `https://api.github.com/repos/${repo.owner}/${repo.name}`;
  const response = await request(fetch, `${base}/releases/latest`, API_HEADERS);
  if (response.status === 404) {
    // Dieselbe Antwort für „kein Repo“ und „kein Release“; erst die Frage nach dem Repo trennt
    // beides. `releases/latest` übergeht Entwürfe und Vorabversionen.
    const repoResponse = await request(fetch, base, API_HEADERS);
    const name = formatGitHubRepo(repo);
    if (repoResponse.status === 404)
      throw new ReleaseFailure({ code: 'repo-not-found', repo: name });
    if (!repoResponse.ok) throw new ReleaseFailure({ code: 'http', status: repoResponse.status });
    throw new ReleaseFailure({ code: 'no-release', repo: name });
  }
  if (!response.ok) throw new ReleaseFailure({ code: 'http', status: response.status });
  try {
    return parseReleaseInfo(await response.json());
  } catch (error) {
    throw new ReleaseFailure({ code: 'unexpected', message: messageOf(error) });
  }
}

async function downloadAsset(
  fetch: ReleaseFetch,
  release: ReleaseInfo,
  repo: GitHubRepo,
  asset: PluginAssetName,
): Promise<string | null> {
  const entry = release.assets.find((candidate) => candidate.name === asset);
  if (!entry) return null;
  const limit = PLUGIN_ASSET_LIMITS[asset];
  if (entry.size > limit) throw new ReleaseFailure({ code: 'too-large', asset, limit });
  if (!isReleaseAssetUrl(entry.url, repo)) {
    throw new ReleaseFailure({
      code: 'unexpected',
      message: `${asset} liegt nicht unter den Releases von ${formatGitHubRepo(repo)}.`,
    });
  }
  const response = await request(fetch, entry.url, DOWNLOAD_HEADERS);
  if (!response.ok) throw new ReleaseFailure({ code: 'http', status: response.status });
  // `TextDecoder` entfernt ein BOM am Anfang; `JSON.parse` scheiterte sonst daran.
  return new TextDecoder().decode(await readLimited(response, asset, limit));
}

/**
 * Holt den neuesten Release eines Repos, der weder Entwurf noch Vorabversion ist, samt
 * `manifest.json` und, mit `withCode`, `main.js` und `styles.css` (Bauplan 9.2, Zeile 4).
 * Angefragt werden nur die API von GitHub und die Download-Adressen der Releases desselben Repos.
 */
export async function fetchPluginRelease(
  fetch: ReleaseFetch,
  repo: GitHubRepo,
  withCode: boolean,
): Promise<PluginReleaseResult> {
  try {
    const release = await latestRelease(fetch, repo);
    // Nach einer Umbenennung leitet die API um, und die Downloads tragen den neuen Namen.
    const actual = repoOfReleasePage(release.url) ?? repo;
    const missing = (asset: PluginAssetName): never => {
      throw new ReleaseFailure({
        code: 'asset-missing',
        repo: formatGitHubRepo(actual),
        tag: release.tag,
        asset,
      });
    };
    const manifest =
      (await downloadAsset(fetch, release, actual, 'manifest.json')) ?? missing('manifest.json');
    const main = withCode
      ? ((await downloadAsset(fetch, release, actual, 'main.js')) ?? missing('main.js'))
      : null;
    const styles = withCode ? await downloadAsset(fetch, release, actual, 'styles.css') : null;
    return {
      ok: true,
      release: {
        repo: formatGitHubRepo(actual),
        tag: release.tag,
        url: release.url,
        manifest,
        main,
        styles,
      },
    };
  } catch (error) {
    if (error instanceof ReleaseFailure) return { ok: false, error: error.detail };
    return { ok: false, error: { code: 'unexpected', message: messageOf(error) } };
  }
}

/**
 * Beantwortet {@link PLUGIN_RELEASE_CHANNELS.fetch}. Der Renderer nennt nur `owner/repo`; eine
 * Anfrage in anderer Form scheitert schon an der Prüfung.
 */
export function registerPluginReleaseIpc(options: {
  ipcMain: PluginReleaseIpcMain;
  fetch: ReleaseFetch;
}): void {
  options.ipcMain.handle(PLUGIN_RELEASE_CHANNELS.fetch, (_event, value) => {
    const { repo, withCode } = parsePluginReleaseRequest(value);
    return fetchPluginRelease(options.fetch, repo, withCode);
  });
}
