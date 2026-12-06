import type { VaultEntry } from '@mycel/core';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import type { Menu } from './menu';

/** Wo das Menü aufgeht; die Namen sind die, die Plugins aus dem Ereignis `file-menu` kennen. */
export type FileMenuSource = 'file-explorer-context-menu' | 'tab-header';

export interface FileMenuContext {
  /** Die Datei oder der Ordner, um den es geht. */
  readonly entry: VaultEntry;
  readonly source: FileMenuSource;
  /** Beim Menü eines Tabs: dieser Tab. */
  readonly leaf?: WorkspaceLeaf;
}

export type FileMenuContributor = (menu: Menu, context: FileMenuContext) => void;

/** Menü einer Mehrfachauswahl; Plugins kennen es als Ereignis `files-menu`. */
export interface FilesMenuContext {
  /** Die gewählten Dateien und Ordner, mindestens zwei. */
  readonly entries: readonly VaultEntry[];
  readonly source: FileMenuSource;
  /** Beim Menü eines Tabs: dieser Tab. */
  readonly leaf?: WorkspaceLeaf;
}

export type FilesMenuContributor = (menu: Menu, context: FilesMenuContext) => void;

/**
 * Beiträge zu den Kontextmenüs von Dateien und Ordnern: interne Plugins und, über die
 * Kompatibilitätsschicht, Community-Plugins (`workspace.on('file-menu')`) hängen hier Einträge an.
 */
export class FileMenus {
  private readonly contributors = new Set<FileMenuContributor>();
  private readonly manyContributors = new Set<FilesMenuContributor>();

  add(contributor: FileMenuContributor): Disposable {
    this.contributors.add(contributor);
    return toDisposable(() => void this.contributors.delete(contributor));
  }

  /**
   * Lässt alle Beiträge ihre Einträge an `menu` hängen, zusammen als eigener Abschnitt. Wer sich
   * davon absetzen will, beginnt mit einer Trennlinie.
   */
  contribute(menu: Menu, context: FileMenuContext): void {
    menu.addSeparator();
    for (const contributor of [...this.contributors]) {
      try {
        contributor(menu, context);
      } catch (error) {
        console.error('Fehler beim Ergänzen eines Dateimenüs:', error);
      }
    }
  }

  /** Wie {@link add}, aber für das Menü einer Mehrfachauswahl (`files-menu`). */
  addMany(contributor: FilesMenuContributor): Disposable {
    this.manyContributors.add(contributor);
    return toDisposable(() => void this.manyContributors.delete(contributor));
  }

  /** Wie {@link contribute}, für die Beiträge zur Mehrfachauswahl. */
  contributeMany(menu: Menu, context: FilesMenuContext): void {
    menu.addSeparator();
    for (const contributor of [...this.manyContributors]) {
      try {
        contributor(menu, context);
      } catch (error) {
        console.error('Fehler beim Ergänzen eines Dateimenüs:', error);
      }
    }
  }
}
