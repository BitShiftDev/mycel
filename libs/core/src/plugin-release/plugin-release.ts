/**
 * Plugins aus dem Release eines GitHub-Repos holen (Bauplan 9.2, Zeile 4): IPC-Vertrag zwischen
 * Renderer und Main-Prozess, Prüfung der Eingaben und Adressen, Fehler in Klartext.
 *
 * Der Renderer nennt nur `owner/repo`, nie eine Adresse; welche Hosts der Main-Prozess anfragt,
 * steht hier fest. So kann auch ein Plugin, das den Kanal selbst aufruft, darüber nichts anderes
 * erreichen als die Releases auf GitHub.
 */
export const PLUGIN_RELEASE_CHANNELS = {
  /** Renderer → Main: {@link PluginReleaseRequest}, Antwort {@link PluginReleaseResult}. */
  fetch: 'mycel:plugin-release:fetch',
} as const;

/** Ein Repository auf GitHub. */
export interface GitHubRepo {
  readonly owner: string;
  readonly name: string;
}

/** Die Dateien eines Plugins, die an einem Release hängen können. */
export type PluginAssetName = 'manifest.json' | 'main.js' | 'styles.css';

/**
 * Obergrenzen je Datei in Byte. Große Plugins wie Excalidraw bündeln mehrere Megabyte; mehr als
 * das Zehnfache davon spricht nicht für ein Plugin.
 */
export const PLUGIN_ASSET_LIMITS: Readonly<Record<PluginAssetName, number>> = {
  'manifest.json': 64 * 1024,
  'main.js': 64 * 1024 * 1024,
  'styles.css': 8 * 1024 * 1024,
};

/**
 * Hosts, von denen der Main-Prozess Antworten annimmt: die API und die Download-Adressen der
 * Releases samt der Server, auf die GitHub dafür umleitet.
 */
export const GITHUB_HOSTS: readonly string[] = [
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
];

export interface PluginReleaseRequest {
  /** `owner/repo`. */
  readonly repo: string;
  /**
   * Auch `main.js` und `styles.css` laden. Ohne nur `manifest.json`, etwa um nach Updates zu
   * suchen; die Downloads zählen nicht gegen die Grenze der GitHub-API.
   */
  readonly withCode: boolean;
}

/** Der neueste Release eines Repos samt den Dateien des Plugins als Text. */
export interface PluginRelease {
  /** `owner/repo` so, wie GitHub es schreibt (nach einer Umbenennung der neue Name). */
  readonly repo: string;
  readonly tag: string;
  /** Seite des Release auf github.com. */
  readonly url: string;
  readonly manifest: string;
  /** `null`, wenn ohne Code angefragt. */
  readonly main: string | null;
  /** `null`, wenn ohne Code angefragt oder am Release keine `styles.css` hängt. */
  readonly styles: string | null;
}

export type PluginReleaseError =
  | { readonly code: 'invalid-repo'; readonly input: string }
  | { readonly code: 'repo-not-found'; readonly repo: string }
  | { readonly code: 'no-release'; readonly repo: string }
  | {
      readonly code: 'asset-missing';
      readonly repo: string;
      readonly tag: string;
      readonly asset: PluginAssetName;
    }
  | { readonly code: 'too-large'; readonly asset: PluginAssetName; readonly limit: number }
  | { readonly code: 'rate-limited'; readonly resetAt: number | null }
  | { readonly code: 'network'; readonly message: string }
  | { readonly code: 'http'; readonly status: number }
  | { readonly code: 'unexpected'; readonly message: string };

/**
 * Fehler kommen als Wert, nicht als Ausnahme: Über IPC bliebe von einer Ausnahme nur ihr Text, und
 * der Renderer soll den Fall erkennen und einen nächsten Schritt nennen.
 */
export type PluginReleaseResult =
  | { readonly ok: true; readonly release: PluginRelease }
  | { readonly ok: false; readonly error: PluginReleaseError };

/** Regeln von GitHub: Nutzer und Organisationen bis 39 Zeichen, Repos aus Buchstaben, `.-_`. */
const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

function isRepoName(name: string): boolean {
  return REPO_PATTERN.test(name) && name !== '.' && name !== '..';
}

/** `owner/repo` genau so, ohne Host und weitere Teile. */
function parseRepoId(text: string): GitHubRepo | null {
  const parts = text.split('/');
  if (parts.length !== 2) return null;
  const [owner = '', name = ''] = parts;
  return OWNER_PATTERN.test(owner) && isRepoName(name) ? { owner, name } : null;
}

/**
 * Liest ein Repo aus der Eingabe: `owner/repo`, `github.com/owner/repo` oder die volle Adresse,
 * auch mit `.git`, Schrägstrich am Ende oder weiteren Teilen wie `/releases`. `null`, wenn die
 * Eingabe kein Repo auf GitHub nennt.
 */
export function parseGitHubRepo(input: string): GitHubRepo | null {
  const text = input.trim();
  const withHost = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^?#]*)/i.exec(text);
  if (!withHost) return parseRepoId(text.replace(/\.git$/i, ''));
  const [owner = '', name = ''] = (withHost[1] ?? '').split('/');
  return parseRepoId(`${owner}/${name.replace(/\.git$/i, '')}`);
}

export function formatGitHubRepo(repo: GitHubRepo): string {
  return `${repo.owner}/${repo.name}`;
}

/**
 * Prüft eine Anfrage aus dem Renderer, bevor der Main-Prozess sie ausführt.
 * @throws Error mit Klartext, wenn die Anfrage kein Repo nennt
 */
export function parsePluginReleaseRequest(value: unknown): {
  readonly repo: GitHubRepo;
  readonly withCode: boolean;
} {
  if (typeof value !== 'object' || value === null) throw new Error('Anfrage fehlt.');
  const { repo, withCode } = value as Record<string, unknown>;
  const parsed = typeof repo === 'string' ? parseRepoId(repo) : null;
  if (!parsed) throw new Error(`Kein Repository der Form owner/repo: ${String(repo)}`);
  if (typeof withCode !== 'boolean') throw new Error('Angabe withCode fehlt.');
  return { repo: parsed, withCode };
}

/** Ob eine Adresse über `https` auf einen der {@link GITHUB_HOSTS} zeigt. */
export function isGitHubHostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && GITHUB_HOSTS.includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Das Repo hinter der Seite eines Release (`https://github.com/o/r/releases/tag/…`). */
export function repoOfReleasePage(url: string): GitHubRepo | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') return null;
    const [owner = '', name = '', releases] = parsed.pathname.split('/').filter(Boolean);
    if (releases !== 'releases' || !OWNER_PATTERN.test(owner) || !isRepoName(name)) return null;
    return { owner, name };
  } catch {
    return null;
  }
}

/** Ob `url` eine Datei an einem Release genau dieses Repos ist. */
export function isReleaseAssetUrl(url: string, repo: GitHubRepo): boolean {
  try {
    const parsed = new URL(url);
    const prefix = `/${repo.owner}/${repo.name}/releases/download/`.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'github.com' &&
      parsed.pathname.toLowerCase().startsWith(prefix) &&
      !parsed.pathname.includes('/../')
    );
  } catch {
    return false;
  }
}

/** Ein Release, wie ihn `GET /repos/{owner}/{repo}/releases/latest` liefert, auf das Nötige gekürzt. */
export interface ReleaseInfo {
  readonly tag: string;
  readonly url: string;
  readonly assets: readonly {
    readonly name: string;
    readonly url: string;
    readonly size: number;
  }[];
}

/**
 * Liest die Antwort der API.
 * @throws Error, wenn die Antwort nicht wie ein Release aussieht
 */
export function parseReleaseInfo(value: unknown): ReleaseInfo {
  if (typeof value !== 'object' || value === null) throw new Error('Antwort ist kein Release.');
  const record = value as Record<string, unknown>;
  const tag = record['tag_name'];
  const url = record['html_url'];
  const assets = record['assets'];
  if (typeof tag !== 'string' || typeof url !== 'string' || !Array.isArray(assets)) {
    throw new Error('Antwort ist kein Release.');
  }
  return {
    tag,
    url,
    assets: assets.flatMap((asset: unknown) => {
      if (typeof asset !== 'object' || asset === null) return [];
      const { name, browser_download_url: assetUrl, size } = asset as Record<string, unknown>;
      if (typeof name !== 'string' || typeof assetUrl !== 'string') return [];
      return [{ name, url: assetUrl, size: typeof size === 'number' ? size : 0 }];
    }),
  };
}

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${Math.round(bytes / 1024 / 1024)} MB`
    : `${Math.round(bytes / 1024)} kB`;
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())} Uhr`;
}

/** Klartext mit nächstem Schritt für Hinweise und die Fehlerzeile in den Einstellungen. */
export function describePluginReleaseError(error: PluginReleaseError): string {
  switch (error.code) {
    case 'invalid-repo':
      return 'Das ist kein Repository auf GitHub. Gib es als owner/repo oder als Adresse auf github.com an, etwa https://github.com/owner/repo.';
    case 'repo-not-found':
      return `Das Repository ${error.repo} gibt es auf GitHub nicht, oder es ist privat. Prüfe die Schreibweise.`;
    case 'no-release':
      return `${error.repo} hat keinen veröffentlichten Release. Mycel installiert nur Plugins mit Release; Vorabversionen und reiner Quelltext gehen noch nicht.`;
    case 'asset-missing':
      return `Am Release ${error.tag} von ${error.repo} hängt keine ${error.asset}. So lässt sich das Plugin nicht installieren; frage beim Autor nach.`;
    case 'too-large':
      return `${error.asset} ist größer als ${formatBytes(error.limit)}. So große Dateien installiert Mycel nicht.`;
    case 'rate-limited':
      return error.resetAt === null
        ? 'GitHub nimmt gerade keine Anfragen mehr an (ohne Anmeldung 60 je Stunde). Versuche es in einer Stunde noch einmal.'
        : `GitHub nimmt ohne Anmeldung 60 Anfragen je Stunde an, die sind aufgebraucht. Versuche es ab ${formatTime(error.resetAt)} noch einmal.`;
    case 'network':
      return `GitHub ist nicht erreichbar (${error.message}). Prüfe die Internetverbindung und versuche es noch einmal.`;
    case 'http':
      return `GitHub antwortete mit Status ${error.status}. Versuche es später noch einmal.`;
    case 'unexpected':
      return `Das Herunterladen ist fehlgeschlagen: ${error.message}`;
  }
}
