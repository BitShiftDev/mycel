import { prepareFuzzySearch, sortSearchResults, type SearchResult } from '@mycel/api-v2';

/** Eine Datei, wie sie der Quick Switcher anbietet. */
export interface SwitcherFile {
  readonly path: string;
  readonly mtime: number;
  /** Aus dem Frontmatter (`aliases`), nur bei Notizen. */
  readonly aliases: readonly string[];
}

export type SwitcherItem =
  | {
      readonly kind: 'file';
      readonly path: string;
      /** Name ohne `.md`; andere Endungen bleiben sichtbar. */
      readonly title: string;
      /** Ordner, leer im Stamm. */
      readonly folder: string;
      /** Treffer im Pfad ohne `.md`, also `folder/title`. */
      readonly match: SearchResult;
    }
  | {
      readonly kind: 'alias';
      readonly path: string;
      readonly alias: string;
      readonly match: SearchResult;
    }
  | { readonly kind: 'create'; readonly name: string; readonly match: SearchResult };

/** Treffer im Dateinamen zählen mehr als solche, die sich über Ordner verteilen. */
const NAME_BONUS = 2;
const NO_MATCH: SearchResult = { score: 0, matches: [] };

function displayPath(path: string): string {
  return path.toLowerCase().endsWith('.md') ? path.slice(0, -3) : path;
}

function splitPath(path: string): { folder: string; title: string } {
  const shown = displayPath(path);
  const slash = shown.lastIndexOf('/');
  return slash < 0
    ? { folder: '', title: shown }
    : { folder: shown.slice(0, slash), title: shown.slice(slash + 1) };
}

function fileItem(path: string, match: SearchResult): SwitcherItem {
  return { kind: 'file', path, ...splitPath(path), match };
}

/**
 * Ordnet Dateien und Aliasse für den Quick Switcher (Bauplan 5, P2).
 *
 * Ohne Anfrage kommen zuerst die zuletzt geöffneten Dateien, dann die übrigen nach Änderungszeit.
 * Mit Anfrage sucht er unscharf im Dateinamen (mit Vorrang) und im ganzen Pfad sowie in den
 * Aliassen. Passt kein Name genau, bietet er am Ende an, die Notiz anzulegen.
 */
export function rankSwitcherItems(
  files: readonly SwitcherFile[],
  query: string,
  recent: readonly string[],
): SwitcherItem[] {
  const trimmed = query.trim();
  if (trimmed === '') {
    const byPath = new Map(files.map((file) => [file.path, file]));
    const recentFiles = recent.flatMap((path) => byPath.get(path) ?? []);
    const recentPaths = new Set(recentFiles.map((file) => file.path));
    const rest = files
      .filter((file) => !recentPaths.has(file.path))
      .sort((a, b) => b.mtime - a.mtime);
    return [...recentFiles, ...rest].map((file) => fileItem(file.path, NO_MATCH));
  }

  const search = prepareFuzzySearch(trimmed);
  const results: SwitcherItem[] = [];
  let exact = false;
  const lowerQuery = displayPath(trimmed).toLowerCase();
  for (const file of files) {
    const { folder, title } = splitPath(file.path);
    const shown = displayPath(file.path);
    if (shown.toLowerCase() === lowerQuery || title.toLowerCase() === lowerQuery) exact = true;
    const offset = folder === '' ? 0 : folder.length + 1;
    const inName = search(title);
    if (inName) {
      const matches = inName.matches.map(([start, end]): [number, number] => [
        start + offset,
        end + offset,
      ]);
      results.push(fileItem(file.path, { score: inName.score + NAME_BONUS, matches }));
    } else {
      const inPath = search(shown);
      if (inPath) results.push(fileItem(file.path, inPath));
    }
    for (const alias of file.aliases) {
      if (alias.toLowerCase() === lowerQuery) exact = true;
      const match = search(alias);
      if (match) {
        results.push({
          kind: 'alias',
          path: file.path,
          alias,
          match: { score: match.score + NAME_BONUS, matches: match.matches },
        });
      }
    }
  }
  sortSearchResults(results);
  if (!exact) results.push({ kind: 'create', name: trimmed, match: NO_MATCH });
  return results;
}

/**
 * Pfad der neuen Notiz zu einer Eingabe; Ordner in der Eingabe bleiben erhalten. Angelegt wird
 * immer eine Notiz, deshalb bekommt jede Eingabe ohne `.md` die Endung, auch `Version 1.2`.
 */
export function newNotePath(name: string): string {
  const cleaned = name
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');
  return cleaned.toLowerCase().endsWith('.md') ? cleaned : `${cleaned}.md`;
}
