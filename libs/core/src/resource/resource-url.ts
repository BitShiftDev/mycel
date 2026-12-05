import { normalizePath } from '../vault/normalize-path';

/**
 * URLs, unter denen `<img>`, `<video>`, `<audio>` und `fetch` die Dateien eines geöffneten Vaults
 * laden (Bauplan 4, eigenes Protokoll im Main-Prozess; Bauplan 6.2, Stufe 1: `getResourcePath`).
 * Der Renderer baut sie synchron, der Main-Prozess beantwortet sie; wie beim IPC-Vertrag
 * importieren beide Seiten diese Datei.
 *
 * Form: `mycel-file://<vault-kennung>/<pfad>?<mtime>`. Die Kennung vergibt der Main-Prozess beim
 * Öffnen zufällig: Nur wer sie kennt, kommt an Dateien, und nach dem Schließen gilt sie nicht mehr.
 * Der Name ist ein eigener, nicht der von Obsidian (CONTRIBUTING.md, Marke).
 */
export const RESOURCE_SCHEME = 'mycel-file';

/** Anfang aller URLs eines Vaults; endet mit `/` und steht für den Vault-Stamm. */
export function resourceBaseUrl(vaultId: string): string {
  return `${RESOURCE_SCHEME}://${vaultId}/`;
}

/**
 * URL für einen vault-relativen Pfad. `mtime` hängt als Abfrage an, damit eine geänderte Datei
 * eine neue URL bekommt und nicht aus dem Cache kommt; den Main-Prozess kümmert sie nicht.
 */
export function resourceUrl(base: string, path: string, mtime?: number): string {
  const normalized = normalizePath(path);
  if (normalized === '/') return base;
  const encoded = normalized.split('/').map(encodeURIComponent).join('/');
  return mtime === undefined ? base + encoded : `${base}${encoded}?${Math.round(mtime)}`;
}

export interface ResourceTarget {
  readonly vaultId: string;
  /** Vault-relativer, normalisierter Pfad; `/` ist der Stamm. */
  readonly path: string;
}

/** Name, der in einem Pfadteil nichts zu suchen hat: Traversal oder versteckte Trenner. */
function isUnsafeSegment(name: string): boolean {
  return name === '.' || name === '..' || /[/\\\0]/.test(name);
}

/**
 * Zerlegt eine Ressourcen-URL; `null`, wenn sie keine ist oder der Pfad aus dem Vault zeigen
 * könnte, etwa über `%2F` in einem Namen. Ein ausgeschriebenes `..` löst schon `URL` auf, ohne
 * über den Stamm hinauszukommen.
 */
export function parseResourceUrl(url: string): ResourceTarget | null {
  let parsed: URL;
  const segments: string[] = [];
  try {
    parsed = new URL(url);
    for (const segment of parsed.pathname.split('/')) segments.push(decodeURIComponent(segment));
  } catch {
    return null;
  }
  if (parsed.protocol !== `${RESOURCE_SCHEME}:` || parsed.host === '') return null;
  if (segments.some(isUnsafeSegment)) return null;
  return { vaultId: parsed.host, path: normalizePath(segments.join('/')) };
}
