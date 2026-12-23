import {
  normalizeLineEndings,
  VaultFile,
  VaultFolder,
  type Vault,
  type VaultEntry,
} from '@mycel/core';
import { t } from '@mycel/i18n';
import type { Workspace } from '../workspace/workspace';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from './markdown-view';

/** Die offenen Editoren einer Datei, auch in der Leseansicht und in eigenen Fenstern. */
export function markdownViewsOf(workspace: Workspace, file: VaultFile): MarkdownView[] {
  return workspace
    .getLeavesOfType(MARKDOWN_VIEW_TYPE)
    .map((leaf) => leaf.view)
    .filter((view): view is MarkdownView => view instanceof MarkdownView && view.file === file);
}

/** Speichert alle offenen Notizen, damit die Festplatte den Stand der Editoren hat. */
export async function saveOpenEditors(workspace: Workspace): Promise<void> {
  for (const leaf of workspace.getLeavesOfType(MARKDOWN_VIEW_TYPE)) {
    if (leaf.view instanceof MarkdownView) await leaf.view.save();
  }
}

/** Der Text einer Datei, wie ihn der Nutzer sieht: aus einem offenen Editor, sonst vom Vault. */
export async function readCurrent(
  vault: Vault,
  workspace: Workspace,
  file: VaultFile,
): Promise<string> {
  return markdownViewsOf(workspace, file)[0]?.getViewData() ?? vault.read(file);
}

/**
 * Schreibt eine Datei. Ist sie offen, geht der Text durch den Editor: Dort lässt er sich mit
 * Strg+Z zurücknehmen, und Ungespeichertes überschreibt ihn nicht gleich wieder.
 */
async function write(
  vault: Vault,
  workspace: Workspace,
  file: VaultFile,
  data: string,
): Promise<void> {
  const view = markdownViewsOf(workspace, file)[0];
  if (!view) {
    await vault.modify(file, data);
    return;
  }
  view.setViewData(data);
  await view.save();
  // `save` meldet Fehler selbst; wer danach etwa eine Quelle löscht, muss sich darauf verlassen.
  if (normalizeLineEndings(await vault.read(file)) !== view.getViewData()) {
    throw new Error(t('editor.notSaved', { path: file.path }));
  }
}

/**
 * Bis zu dieser Größe (Byte, alle Dateien zusammen) merkt sich {@link VaultChanges.trashEntry}
 * den Inhalt im Speicher. Darüber kostet es zu viel Arbeitsspeicher; die Oberfläche fragt dann
 * vorher nach, weil Rückgängig fehlt.
 */
export const UNDO_SNAPSHOT_LIMIT = 64 * 1024 * 1024;

/** Gesamtgröße der Dateien unter einem Eintrag. */
export function entrySize(entry: VaultEntry): number {
  if (entry instanceof VaultFile) return entry.stat.size;
  return entry instanceof VaultFolder
    ? entry.children.reduce((sum, child) => sum + entrySize(child), 0)
    : 0;
}

type SnapshotNode =
  | { readonly kind: 'folder'; readonly path: string }
  | { readonly kind: 'text'; readonly path: string; readonly data: string }
  | { readonly kind: 'binary'; readonly path: string; readonly data: ArrayBuffer };

interface Snapshot {
  /** Pfad des Eintrags, der in den Papierkorb ging. */
  readonly path: string;
  /** Ordner vor ihren Dateien, so legt sie {@link restoreSnapshot} an. */
  readonly nodes: readonly SnapshotNode[];
}

/**
 * Liest den Inhalt eines Eintrags: offene Notizen mit dem Text des Editors, alles andere als
 * Bytes (so überstehen auch Bilder und Anhänge das Zurückholen).
 */
async function takeSnapshot(
  vault: Vault,
  workspace: Workspace,
  entry: VaultEntry,
): Promise<Snapshot> {
  const nodes: SnapshotNode[] = [];
  const walk = async (current: VaultEntry): Promise<void> => {
    if (current instanceof VaultFolder) {
      nodes.push({ kind: 'folder', path: current.path });
      for (const child of [...current.children]) await walk(child);
    } else if (current instanceof VaultFile) {
      if (markdownViewsOf(workspace, current).length > 0) {
        nodes.push({
          kind: 'text',
          path: current.path,
          data: await readCurrent(vault, workspace, current),
        });
      } else {
        nodes.push({ kind: 'binary', path: current.path, data: await vault.readBinary(current) });
      }
    }
  };
  await walk(entry);
  return { path: entry.path, nodes };
}

async function restoreSnapshot(vault: Vault, snapshot: Snapshot): Promise<void> {
  for (const node of snapshot.nodes) {
    if (vault.getEntry(node.path)) continue;
    if (node.kind === 'folder') await vault.createFolder(node.path);
    else if (node.kind === 'text') await vault.create(node.path, node.data);
    else await vault.createBinary(node.path, node.data);
  }
}

type Undo = () => Promise<string | null>;

/**
 * Eine Reihe von Änderungen an Dateien, die sich gemeinsam zurücknehmen lässt: Grundlage für
 * „Rückgängig statt Rückfrage“ beim Wiederherstellen und im Note Composer.
 *
 * Zurückgenommen wird nur, was seither niemand angefasst hat; alles andere bleibt, und
 * {@link undo} nennt die Pfade.
 */
export class VaultChanges {
  private readonly undos: Undo[] = [];

  constructor(
    private readonly vault: Vault,
    private readonly workspace: Workspace,
  ) {}

  /** Ob nichts zurückzunehmen ist, weil nichts geschah. */
  get isEmpty(): boolean {
    return this.undos.length === 0;
  }

  async modify(file: VaultFile, data: string): Promise<void> {
    const before = await readCurrent(this.vault, this.workspace, file);
    if (before === data) return;
    // Schon vor dem Schreiben vormerken: Bricht es halb ab, lässt es sich trotzdem zurücknehmen.
    let after = data;
    this.undos.push(async () => {
      if (this.vault.getFile(file.path) !== file) return file.path;
      const current = await readCurrent(this.vault, this.workspace, file);
      if (current === before) return null;
      if (current !== after) return file.path;
      await write(this.vault, this.workspace, file, before);
      return null;
    });
    await write(this.vault, this.workspace, file, data);
    // Der Editor vereinheitlicht Zeilenenden; verglichen wird mit dem, was wirklich dasteht.
    after = await readCurrent(this.vault, this.workspace, file);
  }

  async create(path: string, data: string): Promise<VaultFile> {
    const file = await this.vault.create(path, data);
    this.undos.push(async () => {
      if (this.vault.getFile(file.path) !== file) return null;
      if ((await readCurrent(this.vault, this.workspace, file)) !== data) return file.path;
      await this.vault.trash(file);
      return null;
    });
    return file;
  }

  /** Legt eine Datei aus Bytes an; Rückgängig verschiebt sie in den Papierkorb, solange sie da ist. */
  async createBinary(path: string, data: ArrayBuffer): Promise<VaultFile> {
    const file = await this.vault.createBinary(path, data);
    this.undos.push(async () => {
      if (this.vault.getFile(file.path) === file) await this.vault.trash(file);
      return null;
    });
    return file;
  }

  /** Verschiebt in den Papierkorb; Rückgängig legt die Datei mit ihrem letzten Text neu an. */
  async trash(file: VaultFile): Promise<void> {
    const path = file.path;
    const before = await readCurrent(this.vault, this.workspace, file);
    await this.vault.trash(file);
    this.undos.push(async () => {
      if (this.vault.getEntry(path)) return path;
      await this.vault.create(path, before);
      return null;
    });
  }

  /**
   * Benennt um oder verschiebt (Bauplan 9.1, Punkt 6). Rückgängig bringt den Eintrag zurück,
   * sofern er seither nicht woanders liegt und sein alter Platz frei ist.
   */
  async rename(entry: VaultEntry, newPath: string): Promise<void> {
    const from = entry.path;
    await this.vault.rename(entry, newPath);
    const to = entry.path;
    this.undos.push(async () => {
      if (this.vault.getEntry(to) !== entry) return to;
      if (this.vault.getEntry(from)) return from;
      await this.vault.rename(entry, from);
      return null;
    });
  }

  /** Legt einen Ordner an; Rückgängig entfernt ihn nur, solange er leer ist. */
  async createFolder(path: string): Promise<VaultFolder> {
    const folder = await this.vault.createFolder(path);
    this.undos.push(async () => {
      if (this.vault.getFolder(folder.path) !== folder) return null;
      if (folder.children.length > 0) return folder.path;
      await this.vault.trash(folder);
      return null;
    });
    return folder;
  }

  /**
   * Verschiebt eine Datei oder einen Ordner samt Inhalt in den Papierkorb. Vorher merkt sich
   * die Änderung den Inhalt, damit Rückgängig alles neu anlegt (der Papierkorb des Systems bleibt
   * unberührt; Änderungszeiten der Dateien gehen dabei verloren). Bei mehr als
   * {@link UNDO_SNAPSHOT_LIMIT} Byte gibt es kein Rückgängig; der Rückgabewert sagt, ob es
   * eines gibt.
   */
  async trashEntry(entry: VaultEntry): Promise<boolean> {
    const snapshot =
      entrySize(entry) <= UNDO_SNAPSHOT_LIMIT
        ? await takeSnapshot(this.vault, this.workspace, entry)
        : null;
    await this.vault.trash(entry);
    if (!snapshot) return false;
    this.undos.push(async () => {
      if (this.vault.getEntry(snapshot.path)) return snapshot.path;
      await restoreSnapshot(this.vault, snapshot);
      return null;
    });
    return true;
  }

  /** Nimmt alles in umgekehrter Reihenfolge zurück; liefert Pfade, die so bleiben mussten. */
  async undo(): Promise<string[]> {
    const skipped: string[] = [];
    for (let undo = this.undos.pop(); undo; undo = this.undos.pop()) {
      const path = await undo();
      if (path !== null) skipped.push(path);
    }
    return skipped;
  }
}
