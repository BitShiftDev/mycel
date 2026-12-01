import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  inject,
  signal,
  ViewEncapsulation,
  type OnDestroy,
} from '@angular/core';
import type { HoverParent, LeafMode } from '@mycel/api-v2';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { toFileTree, type FileTreeNode } from './file-tree';

/** Quelle der Hover-Links aus dem Dateibaum; die Vorschau erscheint dort nur mit Strg bzw. ⌘. */
export const FILE_EXPLORER_HOVER_SOURCE = 'file-explorer';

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
export class FileExplorer implements OnDestroy {
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly hoverParent: HoverParent = { hoverPopover: null };

  /** Aufgeklappte Ordner; anfangs alle zu. */
  private readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected readonly tree = computed(() => {
    this.session.treeVersion();
    const vault = this.session.vault();
    return vault ? toFileTree(vault.root) : [];
  });
  protected readonly activeFile = computed(() => this.session.layout()?.activeFile ?? null);

  ngOnDestroy(): void {
    this.hoverParent.hoverPopover?.hide();
  }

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

  /** Seitenvorschau der Datei, wenn Strg bzw. ⌘ gedrückt ist (Bauplan 5, P2). */
  protected previewFile(node: FileTreeNode, event: MouseEvent): void {
    this.navigation.hover(event, FILE_EXPLORER_HOVER_SOURCE, this.hoverParent, node.path);
  }
}
