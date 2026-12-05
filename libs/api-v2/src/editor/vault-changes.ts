import type { Vault, VaultFile } from '@mycel/core';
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
  if ((await vault.read(file)) !== view.getViewData()) {
    throw new Error(`„${file.path}“ ließ sich nicht speichern.`);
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
