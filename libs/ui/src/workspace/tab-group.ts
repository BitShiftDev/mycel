import { Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import type { LeafSnapshot, TabsSnapshot } from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';
import { LeafSlot } from './leaf-slot';

/**
 * Eine Tab-Gruppe: Tab-Leiste und darunter die Tabs als reines DOM. Strukturklassen wie in der
 * Theme-Doku (`workspace-tabs`, `workspace-tab-header`, `workspace-tab-container`), damit Themes
 * greifen (Bauplan 6.3); deshalb ohne View-Kapselung (Bauplan 4.1, Regel 5).
 */
@Component({
  selector: 'my-tab-group',
  imports: [LeafSlot],
  templateUrl: './tab-group.html',
  styleUrl: './tab-group.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'workspace-tabs',
    '[class.mod-active]': 'containsActiveLeaf()',
  },
})
export class TabGroup {
  private readonly session = inject(VaultSession);

  readonly group = input.required<TabsSnapshot>();

  protected readonly leafIds = computed(() => this.group().leaves.map((leaf) => leaf.id));
  protected readonly containsActiveLeaf = computed(() =>
    this.group().leaves.some((leaf) => leaf.active),
  );

  protected activateLeaf(leaf: LeafSnapshot): void {
    const workspace = this.session.workspace();
    const target = workspace?.getLeafById(leaf.id);
    if (workspace && target) workspace.setActiveLeaf(target);
  }

  protected closeLeaf(leaf: LeafSnapshot): void {
    this.session.workspace()?.getLeafById(leaf.id)?.detach();
  }
}
