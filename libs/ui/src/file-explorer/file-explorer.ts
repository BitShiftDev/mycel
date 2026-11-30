import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal, ViewEncapsulation } from '@angular/core';
import type { LeafMode } from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';
import { toFileTree, type FileTreeNode } from './file-tree';

/**
 * Inhalt der View „Dateien“: der Vault als Baum. Klassen wie in der Theme-Doku (`nav-folder`,
 * `nav-file`, `tree-item-self` …), damit Themes und Plugins, die den Dateibaum gestalten, greifen
 * (Bauplan 6.3).
 */
@Component({
  selector: 'my-file-explorer',
  imports: [NgTemplateOutlet],
  templateUrl: './file-explorer.html',
  styleUrl: './file-explorer.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'nav-files-container' },
})
export class FileExplorer {
  private readonly session = inject(VaultSession);

  /** Aufgeklappte Ordner; anfangs alle zu. */
  private readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected readonly tree = computed(() => {
    this.session.treeVersion();
    const vault = this.session.vault();
    return vault ? toFileTree(vault.root) : [];
  });
  protected readonly activeFile = computed(() => this.session.layout()?.activeFile ?? null);

  protected isExpanded(node: FileTreeNode): boolean {
    return this.expanded().has(node.path);
  }

  protected toggleFolder(node: FileTreeNode): void {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (!next.delete(node.path)) next.add(node.path);
      return next;
    });
  }

  /** Klick öffnet im zuletzt genutzten Tab, mit Strg/Cmd in einem neuen. */
  protected openFile(node: FileTreeNode, event: MouseEvent): void {
    const mode: LeafMode = event.ctrlKey || event.metaKey ? 'tab' : false;
    this.session
      .workspace()
      ?.openFile(node.path, mode)
      .catch((error: unknown) => this.session.error.set(String(error)));
  }
}
