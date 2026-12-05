import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { LeafSnapshot, TabsSnapshot } from '@mycel/api-v2';
import { Icon } from '../icons/icon';
import { VaultSession } from '../session/vault-session';
import { createLeafMenu } from './leaf-actions';
import { leafMenuItems } from './leaf-menu-items';
import { LeafSlot } from './leaf-slot';
import { dropIndexAt, droppedOutside, dropZoneAt, TabDrag, type DropZone } from './tab-drag';

/**
 * Eine Tab-Gruppe: Tab-Leiste und darunter die Tabs als reines DOM. Strukturklassen wie in der
 * Theme-Doku (`workspace-tabs`, `workspace-tab-header`, `workspace-tab-container`), damit Themes
 * greifen (Bauplan 6.3); deshalb ohne View-Kapselung (Bauplan 4.1, Regel 5).
 *
 * Tabs lassen sich ziehen (Bauplan 5, P1): in der Leiste umsortieren, in eine andere Gruppe legen,
 * an den Rand eines Bereichs zum Teilen und aus dem Fenster heraus in ein eigenes Fenster. Das
 * Kontextmenü bietet dieselben Wege ohne Ziehen. Native Drag-and-drop statt Angular CDK, weil
 * Tabs zwischen Hauptfenster und Popouts wandern; die Ereignisse kommen von jedem Fenster.
 */
@Component({
  selector: 'my-tab-group',
  imports: [Icon, LeafSlot],
  templateUrl: './tab-group.html',
  styleUrl: './tab-group.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'workspace-tabs',
    '[class.mod-active]': 'containsActiveLeaf()',
    '[style.flex-grow]': 'group().size',
  },
})
export class TabGroup {
  private readonly session = inject(VaultSession);
  private readonly drag = inject(TabDrag);
  private readonly destroyRef = inject(DestroyRef);

  readonly group = input.required<TabsSnapshot>();

  private readonly headerList = viewChild.required<ElementRef<HTMLElement>>('headerList');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');

  /** Einfügeposition in der Leiste, solange ein Tab darüber schwebt. */
  protected readonly dropIndex = signal<number | null>(null);
  /** Ablagezone über dem Inhalt, solange ein Tab darüber schwebt. */
  protected readonly dropZone = signal<DropZone | null>(null);

  protected readonly leafIds = computed(() => this.group().leaves.map((leaf) => leaf.id));
  protected readonly containsActiveLeaf = computed(() =>
    this.group().leaves.some((leaf) => leaf.active),
  );

  constructor() {
    // Im Capture-Schritt, damit Views wie der Editor einen gezogenen Tab nicht als Text ablegen.
    afterNextRender(() => this.listenForContentDrops());
  }

  protected activateLeaf(leaf: LeafSnapshot): void {
    const workspace = this.session.workspace();
    const target = workspace?.getLeafById(leaf.id);
    if (workspace && target) workspace.setActiveLeaf(target);
  }

  protected closeLeaf(leaf: LeafSnapshot): void {
    this.session.workspace()?.getLeafById(leaf.id)?.detach();
  }

  protected openLeafMenu(event: MouseEvent, leaf: LeafSnapshot): void {
    const workspace = this.session.workspace();
    const workbench = this.session.workbench();
    const target = workspace?.getLeafById(leaf.id);
    if (!workspace || !workbench || !target) return;
    const report = (error: unknown) => this.session.error.set(String(error));
    createLeafMenu(
      workspace,
      target,
      workbench.icons,
      report,
      workbench.bookmarks,
      leafMenuItems(workbench, target),
    ).showAtMouseEvent(event);
  }

  protected startDrag(event: DragEvent, leaf: LeafSnapshot): void {
    this.drag.start(event, leaf.id);
  }

  /** Außerhalb jedes Fensters losgelassen: Der Tab bekommt ein eigenes Fenster. */
  protected endDrag(event: DragEvent, leaf: LeafSnapshot): void {
    this.drag.end();
    const view = (event.target as Node | null)?.ownerDocument?.defaultView;
    const workspace = this.session.workspace();
    const target = workspace?.getLeafById(leaf.id);
    if (!view || !workspace || !target || !droppedOutside(event, view)) return;
    workspace.moveLeafToWindow(target, {
      x: event.screenX,
      y: event.screenY,
      width: Math.max(400, Math.round(view.innerWidth * 0.6)),
      height: Math.max(300, Math.round(view.innerHeight * 0.6)),
    });
  }

  protected dragOverHeaders(event: DragEvent): void {
    if (!this.drag.draggedLeaf(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.dropIndex.set(dropIndexAt(this.headers(), event.clientX));
  }

  protected leaveHeaders(event: DragEvent): void {
    const container = event.currentTarget as HTMLElement;
    if (!container.contains(event.relatedTarget as Node | null)) this.dropIndex.set(null);
  }

  protected dropOnHeaders(event: DragEvent): void {
    const leafId = this.drag.draggedLeaf(event);
    const index = this.dropIndex();
    this.dropIndex.set(null);
    const workspace = this.session.workspace();
    const leaf = leafId ? workspace?.getLeafById(leafId) : null;
    if (!workspace || !leaf || index === null) return;
    event.preventDefault();
    workspace.moveLeaf(leaf, this.group().id, index);
  }

  private headers(): Element[] {
    return [...this.headerList().nativeElement.querySelectorAll(':scope > .workspace-tab-header')];
  }

  private listenForContentDrops(): void {
    const el = this.content().nativeElement;
    const over = (event: DragEvent) => {
      if (!this.drag.draggedLeaf(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      this.dropZone.set(dropZoneAt(el.getBoundingClientRect(), event.clientX, event.clientY));
    };
    const leave = (event: DragEvent) => {
      if (!el.contains(event.relatedTarget as Node | null)) this.dropZone.set(null);
    };
    const drop = (event: DragEvent) => {
      const leafId = this.drag.draggedLeaf(event);
      const zone = this.dropZone();
      this.dropZone.set(null);
      if (!leafId || !zone) return;
      event.preventDefault();
      event.stopPropagation();
      this.dropLeaf(leafId, zone);
    };
    el.addEventListener('dragover', over, true);
    el.addEventListener('dragleave', leave, true);
    el.addEventListener('drop', drop, true);
    this.destroyRef.onDestroy(() => {
      el.removeEventListener('dragover', over, true);
      el.removeEventListener('dragleave', leave, true);
      el.removeEventListener('drop', drop, true);
    });
  }

  private dropLeaf(leafId: string, zone: DropZone): void {
    const workspace = this.session.workspace();
    const leaf = workspace?.getLeafById(leafId);
    if (!workspace || !leaf) return;
    const groupId = this.group().id;
    switch (zone) {
      case 'center':
        workspace.moveLeaf(leaf, groupId);
        break;
      case 'left':
      case 'right':
        workspace.moveLeafBeside(leaf, groupId, 'vertical', zone === 'left');
        break;
      case 'top':
      case 'bottom':
        workspace.moveLeafBeside(leaf, groupId, 'horizontal', zone === 'top');
        break;
    }
  }
}
