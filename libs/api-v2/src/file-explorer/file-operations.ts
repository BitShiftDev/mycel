import {
  normalizePath,
  VaultFile,
  VaultFolder,
  type MetadataCache,
  type Vault,
  type VaultEntry,
} from '@mycel/core';
import { t } from '@mycel/i18n';
import { retargetLinks } from '../composer/composer-text';
import {
  entrySize,
  readCurrent,
  saveOpenEditors,
  UNDO_SNAPSHOT_LIMIT,
  VaultChanges,
} from '../editor/vault-changes';
import type { Workspace } from '../workspace/workspace';
import { availableChildPath, childPath, nameProblemIn, isLinkable } from './entry-names';
import { headingFileName, replaceFirstHeading } from './heading-title';

export interface FileOperationsHost {
  readonly vault: Vault;
  readonly workspace: Workspace;
  readonly metadataCache: MetadataCache;
  /**
   * Ob Links in anderen Notizen beim Verschieben mitziehen (`alwaysUpdateLinks` in `app.json`).
   * Ohne Angabe: ja, weil ein Link, der still ins Leere zeigt, schlimmer ist als eine geänderte
   * Notiz, und Rückgängig es zurücknimmt.
   */
  readonly updateLinks?: () => boolean;
  /**
   * Ob beim Umbenennen einer Notiz auch ihre erste Überschrift den neuen Namen bekommt (die
   * Einstellung „Dateiname folgt der ersten Überschrift“). Ohne Angabe: nein.
   */
  readonly syncHeadings?: () => boolean;
}

/** Ergebnis einer Änderung: was sich zurücknehmen lässt und wie viele Notizen anders wurden. */
export interface OperationResult {
  readonly changes: VaultChanges;
  /** Notizen, in denen Links nachgezogen wurden. */
  readonly relinked: number;
  /** Notizen, deren erste Überschrift dem neuen Namen folgt. */
  readonly retitled: number;
}

export interface TrashResult {
  readonly changes: VaultChanges;
  /** `false`, wenn der Inhalt zu groß war, um ihn für Rückgängig vorzuhalten. */
  readonly undoable: boolean;
}

/** Ein Eintrag samt neuem Pfad. */
interface Move {
  readonly entry: VaultEntry;
  readonly path: string;
}

/** Die obersten Einträge einer Auswahl: Was in einem ebenfalls gewählten Ordner liegt, fällt weg. */
export function topLevelEntries(entries: readonly VaultEntry[]): VaultEntry[] {
  return entries.filter(
    (entry) =>
      !entries.some(
        (other) => other !== entry && other instanceof VaultFolder && isInside(entry, other),
      ),
  );
}

/** Ob `entry` (auch tief) unter `folder` liegt. */
export function isInside(entry: VaultEntry, folder: VaultFolder): boolean {
  for (let parent = entry.parent; parent; parent = parent.parent) {
    if (parent === folder) return true;
  }
  return false;
}

function filesUnder(entry: VaultEntry): VaultFile[] {
  if (entry instanceof VaultFile) return [entry];
  return entry instanceof VaultFolder ? entry.children.flatMap(filesUnder) : [];
}

/** Pfad von `to` aus Sicht des Ordners `fromFolder`, mit `../` wo nötig. */
function relativePath(fromFolder: string, to: string): string {
  const from = fromFolder === '/' || fromFolder === '' ? [] : fromFolder.split('/');
  const target = to.split('/');
  let common = 0;
  while (common < from.length && common < target.length - 1 && from[common] === target[common]) {
    common++;
  }
  return [...Array<string>(from.length - common).fill('..'), ...target.slice(common)].join('/');
}

/**
 * Dateioperationen des Dateibaums (Bauplan 9.1, Punkt 6): Umbenennen, Verschieben, Löschen,
 * Neuer Ordner und Duplizieren. Jede Operation liefert ihre {@link VaultChanges}, damit die
 * Oberfläche „Rückgängig“ anbieten kann, statt vorher zu fragen. Die Operationen sichern vorher
 * offene Editoren und arbeiten über sie, damit nichts Ungespeichertes verloren geht.
 */
export class FileOperations {
  constructor(private readonly host: FileOperationsHost) {}

  /** Warum `name` im Ordner von `entry` nicht geht; `null`, wenn er geht (für Eingabefelder). */
  renameProblem(entry: VaultEntry, name: string): string | null {
    const parent = entry.parent;
    if (!parent) return t('files.rootNotRenamable');
    return nameProblemIn(parent, name, isLinkable(entry), entry);
  }

  /** Benennt einen Eintrag um; `name` ist der volle Name samt Endung. */
  rename(entry: VaultEntry, name: string): Promise<OperationResult> {
    const problem = this.renameProblem(entry, name);
    if (problem) return Promise.reject(new Error(problem));
    const parent = entry.parent;
    if (!parent) return Promise.reject(new Error(t('files.rootNotRenamable')));
    if (name === entry.name) return Promise.resolve(this.nothing());
    return this.relocate([{ entry, path: childPath(parent, name) }]);
  }

  /**
   * Benennt um oder verschiebt auf einen beliebigen neuen Pfad (auch in Ordner, die es noch nicht
   * gibt) und zieht Links nach. Das ist `fileManager.renameFile` der Plugin-API: Sie prüft nur,
   * was der Vault selbst prüft, nicht die Regeln für Namen, die Mycel dem Nutzer vorhält.
   */
  moveTo(entry: VaultEntry, path: string): Promise<OperationResult> {
    const target = normalizePath(path);
    if (target === entry.path) return Promise.resolve(this.nothing());
    return this.relocate([{ entry, path: target }]);
  }

  /** Warum `entry` nicht nach `folder` darf; `null`, wenn es geht. */
  moveProblem(entry: VaultEntry, folder: VaultFolder): string | null {
    if (entry.path === '/') return t('fileActions.rootNotMovable');
    if (entry === folder || (entry instanceof VaultFolder && isInside(folder, entry))) {
      return t('fileActions.intoItself', { name: entry.name });
    }
    if (entry.parent === folder) return null;
    return nameProblemIn(folder, entry.name, isLinkable(entry));
  }

  /** Verschiebt Einträge in einen Ordner; Einträge, die schon dort liegen, bleiben. */
  move(entries: readonly VaultEntry[], folder: VaultFolder): Promise<OperationResult> {
    const moves: Move[] = [];
    for (const entry of topLevelEntries(entries)) {
      const problem = this.moveProblem(entry, folder);
      if (problem) return Promise.reject(new Error(problem));
      if (entry.parent !== folder) moves.push({ entry, path: childPath(folder, entry.name) });
    }
    return moves.length === 0 ? Promise.resolve(this.nothing()) : this.relocate(moves);
  }

  /** Ob das Löschen nicht mehr rückgängig zu machen wäre, weil der Inhalt zu groß ist. */
  exceedsUndoLimit(entries: readonly VaultEntry[]): boolean {
    return (
      topLevelEntries(entries).reduce((sum, entry) => sum + entrySize(entry), 0) >
      UNDO_SNAPSHOT_LIMIT
    );
  }

  /**
   * Verschiebt in den Papierkorb. Links auf gelöschte Notizen bleiben als unaufgelöste Links
   * stehen, damit Rückgängig sie wieder zusammenführt.
   */
  async trash(entries: readonly VaultEntry[]): Promise<TrashResult> {
    const { vault, workspace } = this.host;
    await saveOpenEditors(workspace);
    const changes = new VaultChanges(vault, workspace);
    let undoable = true;
    try {
      for (const entry of topLevelEntries(entries)) {
        if (!(await changes.trashEntry(entry))) undoable = false;
      }
    } catch (error) {
      await changes.undo();
      throw error;
    }
    return { changes, undoable };
  }

  /** Legt einen Ordner „Neuer Ordner“ (oder mit Zähler) in `parent` an. */
  async createFolder(parent: VaultFolder): Promise<VaultFolder> {
    return this.host.vault.createFolder(availableChildPath(parent, t('fileActions.newFolder')));
  }

  /** Legt eine leere Notiz „Unbenannt“ (oder mit Zähler) in `parent` an. */
  async createNote(parent: VaultFolder): Promise<VaultFile> {
    return this.host.vault.create(availableChildPath(parent, t('fileActions.untitled'), '.md'), '');
  }

  /** Kopiert eine Datei neben das Original: „Notiz Kopie.md“, dann „Notiz Kopie 1.md“. */
  async duplicate(file: VaultFile): Promise<OperationResult & { readonly file: VaultFile }> {
    const { vault, workspace } = this.host;
    const parent = file.parent;
    if (!parent) throw new Error(t('fileActions.noFolder'));
    await saveOpenEditors(workspace);
    const suffix = file.extension === '' ? '' : `.${file.extension}`;
    const path = availableChildPath(
      parent,
      t('fileActions.copyName', { name: file.basename }),
      suffix,
    );
    const changes = new VaultChanges(vault, workspace);
    const copy =
      file.extension === 'md'
        ? await changes.create(path, await readCurrent(vault, workspace, file))
        : await changes.createBinary(path, await vault.readBinary(file));
    return { changes, relinked: 0, retitled: 0, file: copy };
  }

  private nothing(): OperationResult {
    return {
      changes: new VaultChanges(this.host.vault, this.host.workspace),
      relinked: 0,
      retitled: 0,
    };
  }

  /**
   * Benennt Einträge um oder verschiebt sie und zieht Links nach. Ablauf: Welche Links wohin
   * zeigen, wird vor dem Verschieben festgehalten (danach lösen sie anders auf); dann geschieht
   * das Verschieben, zuletzt werden nur die Links umgeschrieben, die sonst ins Leere oder auf
   * eine andere Datei zeigen würden. Ein Link, der nach dem Verschieben noch dasselbe trifft
   * (etwa `[[Notiz]]` bei einer Notiz mit eindeutigem Namen), bleibt, wie er ist.
   */
  private async relocate(moves: readonly Move[]): Promise<OperationResult> {
    const { vault, workspace, metadataCache } = this.host;
    await saveOpenEditors(workspace);
    await metadataCache.whenIdle();
    const changes = new VaultChanges(vault, workspace);
    try {
      const plan = this.host.updateLinks?.() === false ? new Map() : await this.planLinks(moves);
      const oldNames = new Map(moves.map(({ entry }) => [entry, entry.name]));
      for (const { entry, path } of moves) await changes.rename(entry, path);
      const relinked = await this.applyLinks(changes, plan);
      const retitled = await this.applyHeadings(changes, oldNames);
      return { changes, relinked, retitled };
    } catch (error) {
      await changes.undo();
      throw error;
    }
  }

  /**
   * Die erste Überschrift einer umbenannten Notiz folgt dem neuen Namen, aber nur, wenn sie ihn
   * vorher schon vorgab: Wer Name und Überschrift bewusst verschieden hält, behält das. Hat die
   * Notiz keine Überschrift, entsteht keine.
   */
  private async applyHeadings(
    changes: VaultChanges,
    oldNames: ReadonlyMap<VaultEntry, string>,
  ): Promise<number> {
    if (this.host.syncHeadings?.() !== true) return 0;
    const { vault, workspace } = this.host;
    let retitled = 0;
    for (const [entry, oldName] of oldNames) {
      if (!(entry instanceof VaultFile) || entry.extension !== 'md') continue;
      const oldBase = oldName.replace(/\.md$/i, '');
      if (oldBase === entry.basename) continue;
      const text = await readCurrent(vault, workspace, entry);
      if (headingFileName(text) !== oldBase) continue;
      const next = replaceFirstHeading(text, entry.basename);
      if (next === null || next === text) continue;
      await changes.modify(entry, next);
      retitled++;
    }
    return retitled;
  }

  /**
   * Hält für jede Notiz, die betroffen sein kann, fest, welche Datei jeder Link-Pfad vor dem
   * Verschieben trifft. Betroffen sind Notizen mit Links auf verschobene Dateien und verschobene
   * Notizen selbst (ihre Links zu anderen Ordnern können relativ gewesen sein).
   */
  private async planLinks(moves: readonly Move[]): Promise<Map<VaultFile, Map<string, VaultFile>>> {
    const { vault, workspace, metadataCache } = this.host;
    const moved = moves.flatMap(({ entry }) => filesUnder(entry));
    const sources = new Set<VaultFile>();
    for (const file of moved) {
      for (const path of metadataCache.getBacklinksForFile(file).keys()) {
        const source = vault.getFile(path);
        if (source) sources.add(source);
      }
      const cache = metadataCache.getCache(file.path);
      if (file.extension === 'md' && cache && hasReferences(cache)) sources.add(file);
    }
    const plan = new Map<VaultFile, Map<string, VaultFile>>();
    for (const source of sources) {
      const targets = new Map<string, VaultFile>();
      const text = await readCurrent(vault, workspace, source);
      retargetLinks(text, ({ path }) => {
        const target = path === '' ? null : metadataCache.getFirstLinkpathDest(path, source.path);
        if (target) targets.set(path, target);
        return null;
      });
      if (targets.size > 0) plan.set(source, targets);
    }
    return plan;
  }

  private async applyLinks(
    changes: VaultChanges,
    plan: ReadonlyMap<VaultFile, ReadonlyMap<string, VaultFile>>,
  ): Promise<number> {
    const { vault, workspace, metadataCache } = this.host;
    let count = 0;
    for (const [source, targets] of plan) {
      if (vault.getFile(source.path) !== source) continue;
      const text = await readCurrent(vault, workspace, source);
      const next = retargetLinks(text, ({ path, subpath }) => {
        const target = targets.get(path);
        if (!target || metadataCache.getFirstLinkpathDest(path, source.path) === target) {
          return null;
        }
        return { path: this.linkPath(target, source, path), subpath };
      });
      if (next === text) continue;
      await changes.modify(source, next);
      count++;
    }
    return count;
  }

  /**
   * Der Link-Pfad, der nach dem Verschieben auf `target` zeigt, in der Schreibweise des alten:
   * relative Pfade bleiben relativ (von der neuen Lage der Quelle aus), Pfade bleiben Pfade, und
   * ein bloßer Name wird der kürzeste eindeutige Name.
   */
  private linkPath(target: VaultFile, source: VaultFile, original: string): string {
    const strip = (path: string) =>
      target.extension === 'md' ? path.slice(0, -'.md'.length) : path;
    if (/^\.\.?\//.test(original.trim())) {
      const relative = strip(relativePath(source.parent?.path ?? '/', target.path));
      return relative.startsWith('.') || !original.trim().startsWith('./')
        ? relative
        : `./${relative}`;
    }
    if (original.includes('/')) return strip(target.path);
    return this.host.metadataCache.fileToLinktext(target, source.path);
  }
}

function hasReferences(cache: {
  readonly links?: readonly unknown[];
  readonly embeds?: readonly unknown[];
  readonly frontmatterLinks?: readonly unknown[];
}): boolean {
  return Boolean(cache.links?.length || cache.embeds?.length || cache.frontmatterLinks?.length);
}
