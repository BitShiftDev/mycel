import type { VaultAdapter } from '../vault/vault-adapter';

/** Angaben aus `manifest.json` eines Themes; alles außer dem Namen ist optional. */
export interface ThemeManifest {
  readonly name: string;
  readonly version?: string;
  readonly minAppVersion?: string;
  readonly author?: string;
  readonly authorUrl?: string;
}

/** Ein installiertes Theme: Ordner unter `themes/` mit `theme.css`. */
export interface ThemeInfo {
  /** Ordnername; unter ihm steht das Theme in `cssTheme`. */
  readonly name: string;
  /** Aus `manifest.json`; `name` ist immer der Ordnername, damit `setTheme(name)` passt. */
  readonly manifest: ThemeManifest;
}

export function themesFolder(configDir: string): string {
  return `${configDir}/themes`;
}

export function themeCssPath(configDir: string, name: string): string {
  return `${themesFolder(configDir)}/${name}/theme.css`;
}

export function snippetsFolder(configDir: string): string {
  return `${configDir}/snippets`;
}

export function snippetPath(configDir: string, name: string): string {
  return `${snippetsFolder(configDir)}/${name}.css`;
}

/** Letzter Teil eines Pfads. */
function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function byName(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
}

async function listFolder(
  adapter: VaultAdapter,
  folder: string,
): Promise<{ readonly files: string[]; readonly folders: string[] }> {
  if ((await adapter.stat(folder))?.type !== 'folder') return { files: [], folders: [] };
  return adapter.list(folder);
}

async function readManifest(adapter: VaultAdapter, path: string): Promise<Partial<ThemeManifest>> {
  try {
    if ((await adapter.stat(path))?.type !== 'file') return {};
    const json: unknown = JSON.parse(await adapter.read(path));
    if (typeof json !== 'object' || json === null) return {};
    const entries = Object.entries(json).filter(([, value]) => typeof value === 'string');
    return Object.fromEntries(entries) as Partial<ThemeManifest>;
  } catch {
    // Ein kaputtes Manifest macht das Theme nicht unbrauchbar; es fehlen nur Angaben.
    return {};
  }
}

/**
 * Installierte Themes nach Namen sortiert (Bauplan 7, „Themes“: `theme.css` plus `manifest.json`
 * in `themes/<name>/`). Ordner ohne `theme.css` fehlen.
 */
export async function listThemes(adapter: VaultAdapter, configDir: string): Promise<ThemeInfo[]> {
  const { folders } = await listFolder(adapter, themesFolder(configDir));
  const themes = await Promise.all(
    folders.map(async (folder): Promise<ThemeInfo | null> => {
      const name = baseName(folder);
      if ((await adapter.stat(`${folder}/theme.css`))?.type !== 'file') return null;
      const manifest = await readManifest(adapter, `${folder}/manifest.json`);
      return { name, manifest: { ...manifest, name } };
    }),
  );
  return themes
    .filter((theme): theme is ThemeInfo => theme !== null)
    .sort((a, b) => byName(a.name, b.name));
}

/** Namen der CSS-Snippets ohne `.css`, nach Namen sortiert. */
export async function listSnippets(adapter: VaultAdapter, configDir: string): Promise<string[]> {
  const { files } = await listFolder(adapter, snippetsFolder(configDir));
  return files
    .map(baseName)
    .filter((name) => name.endsWith('.css') && !name.startsWith('.'))
    .map((name) => name.slice(0, -'.css'.length))
    .sort(byName);
}
