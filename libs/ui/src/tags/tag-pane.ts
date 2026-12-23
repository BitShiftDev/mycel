import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal, ViewEncapsulation } from '@angular/core';
import { getAllTags } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { VaultSession } from '../session/vault-session';
import { GlobalSearch } from '../search/global-search';
import { buildTagTree, type TagNode } from './tag-tree';

/**
 * Inhalt der View „Tags“ (Bauplan 5, P2): alle Tags des Vaults als Baum, verschachtelte Tags
 * (`#a/b`) unter ihrem Elternteil, mit der Zahl der Notizen. Ein Klick sucht die Notizen mit dem
 * Tag (`tag:#a/b`, samt Untertags). Klassen wie in der Theme-Doku (`tag-pane-tag`, `tag-pane-tag-text`,
 * `tag-pane-tag-count`).
 */
@Component({
  selector: 'my-tag-pane',
  imports: [NgTemplateOutlet],
  templateUrl: './tag-pane.html',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'tag-container link-pane' },
})
export class TagPane {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly globalSearch = inject(GlobalSearch);

  /** Aufgeklappte Tags, als Schlüssel in Kleinschreibung; anfangs alle zu. */
  private readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected readonly tree = computed(() => {
    this.session.metadataVersion();
    this.session.treeVersion();
    const vault = this.session.vault();
    const index = this.session.metadataCache();
    if (!vault || !index) return [];
    return buildTagTree(
      vault.markdownFiles().map((file) => {
        const cache = index.getFileCache(file);
        return (cache && getAllTags(cache)) ?? [];
      }),
    );
  });

  protected isExpanded(node: TagNode): boolean {
    return this.expanded().has(node.tag.toLowerCase());
  }

  protected toggle(node: TagNode): void {
    const key = node.tag.toLowerCase();
    this.expanded.update((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected showNotes(node: TagNode): void {
    void this.globalSearch.open(`tag:${node.tag}`);
  }
}
