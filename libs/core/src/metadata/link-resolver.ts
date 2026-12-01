import { normalizePath } from '../vault/normalize-path';
import type { Vault } from '../vault/vault';
import type { VaultFile } from '../vault/vault-entry';

const MD_SUFFIX = '.md';

function folderOf(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '' : path.slice(0, index);
}

function lastSegment(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Schlüssel, unter denen eine Datei verlinkt werden kann: Pfad, bei Notizen auch ohne `.md`. */
function linkKeys(file: VaultFile): string[] {
  const path = file.path.toLowerCase();
  return file.extension.toLowerCase() === 'md' ? [path.slice(0, -MD_SUFFIX.length), path] : [path];
}

/** Löst `./` und `../` gegen einen Ordner auf; `null`, wenn der Pfad den Vault verlässt. */
function joinRelative(folder: string, relative: string): string | null {
  const parts = folder === '' ? [] : folder.split('/');
  for (const part of relative.split('/')) {
    if (part === '.' || part === '') continue;
    if (part === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join('/');
}

/**
 * Löst Link-Pfade zu Dateien auf (`getFirstLinkpathDest`, Bauplan 7, Link-Auflösung).
 *
 * Reihenfolge, in eigenen Worten aus der öffentlichen Beschreibung abgeleitet und durch die
 * Differenztests (Bauplan 10, Schritt 3) zu bestätigen:
 * 1. `./` und `../` gelten nur relativ zum Ordner der Quelle.
 * 2. Der Pfad vom Vault-Stamm aus, ohne Endung zuerst als Notiz (`.md`).
 * 3. Derselbe Pfad relativ zum Ordner der Quelle.
 * 4. Jede Datei, deren Pfad auf den Link endet; bei mehreren die mit den wenigsten Ordnern,
 *    dann die mit dem kürzesten Pfad, dann alphabetisch.
 *
 * Groß- und Kleinschreibung zählt nur, wenn sonst zwei Dateien gleich gut passen. Die Indizes über
 * Namen und Pfade entstehen bei Bedarf und verfallen, sobald sich die Dateimenge ändert.
 */
export class LinkResolver {
  private byName: Map<string, VaultFile[]> | null = null;
  private byPath: Map<string, VaultFile> | null = null;

  constructor(private readonly vault: Vault) {}

  /** Nach Anlegen, Löschen oder Umbenennen von Dateien aufrufen. */
  invalidate(): void {
    this.byName = null;
    this.byPath = null;
  }

  resolve(linkpath: string, sourcePath: string): VaultFile | null {
    const normalized = normalizePath(linkpath.trim());
    const source = normalizePath(sourcePath);
    if (normalized === '/') return this.vault.getFile(source);

    const folder = folderOf(source);
    if (/^\.\.?\//.test(linkpath.trim())) {
      const target = joinRelative(folder, normalized);
      return target === null || target === '' ? null : this.exact(target);
    }
    return (
      this.exact(normalized) ??
      (folder === '' ? null : this.exact(`${folder}/${normalized}`)) ??
      this.bySuffix(normalized)
    );
  }

  /** Wie viele Dateien denselben Link-Namen tragen wie diese (`Notiz` für `Ordner/Notiz.md`). */
  sameNameCount(file: VaultFile): number {
    return this.nameIndex().get(lastSegment(linkKeys(file)[0] ?? ''))?.length ?? 0;
  }

  private exact(path: string): VaultFile | null {
    const withMd = `${path}${MD_SUFFIX}`;
    return (
      this.vault.getFile(withMd) ??
      this.vault.getFile(path) ??
      this.pathIndex().get(withMd.toLowerCase()) ??
      this.pathIndex().get(path.toLowerCase()) ??
      null
    );
  }

  private bySuffix(path: string): VaultFile | null {
    const wanted = path.toLowerCase();
    const candidates = (this.nameIndex().get(lastSegment(wanted)) ?? []).filter((file) =>
      linkKeys(file).some((key) => key === wanted || key.endsWith(`/${wanted}`)),
    );
    if (candidates.length <= 1) return candidates[0] ?? null;
    return [...candidates].sort(compareCandidates(path))[0] ?? null;
  }

  private nameIndex(): Map<string, VaultFile[]> {
    if (this.byName) return this.byName;
    const index = new Map<string, VaultFile[]>();
    for (const file of this.vault.files()) {
      for (const key of new Set(linkKeys(file).map(lastSegment))) {
        const list = index.get(key);
        if (list) list.push(file);
        else index.set(key, [file]);
      }
    }
    this.byName = index;
    return index;
  }

  private pathIndex(): Map<string, VaultFile> {
    if (this.byPath) return this.byPath;
    const index = new Map<string, VaultFile>();
    for (const file of this.vault.files()) {
      const key = file.path.toLowerCase();
      if (!index.has(key)) index.set(key, file);
    }
    this.byPath = index;
    return index;
  }
}

/** Wenige Ordner, kurzer Pfad, genaue Schreibweise, dann alphabetisch: stabil und vorhersehbar. */
function compareCandidates(wanted: string) {
  const depth = (file: VaultFile) => file.path.split('/').length;
  const exactCase = (file: VaultFile) =>
    file.path.endsWith(wanted) || file.path.endsWith(`${wanted}${MD_SUFFIX}`) ? 0 : 1;
  return (a: VaultFile, b: VaultFile) =>
    depth(a) - depth(b) ||
    a.path.length - b.path.length ||
    exactCase(a) - exactCase(b) ||
    (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
