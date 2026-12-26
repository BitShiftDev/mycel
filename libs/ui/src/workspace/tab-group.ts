import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { TRAIL_STRIP_CLASS, type TabsSnapshot, type WorkspaceLeaf } from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';
import { createLeafMenu } from './leaf-actions';
import { leafMenuItems } from './leaf-menu-items';
import { LeafSlot } from './leaf-slot';
import { WindowControlsInset } from '../window/window-controls-inset';
import { TabHeaderSlot } from './tab-header-slot';
import { TrailStrips } from './trail-strips';
import { dropIndexAt, droppedOutside, dropZoneAt, TabDrag, type DropZone } from './tab-drag';

/** So schmal lässt sich eine Spalte im Pfad ziehen. */
const MIN_TRAIL_COLUMN_PX = 220;

/**
 * Eine Tab-Gruppe: Tab-Leiste und darunter die Tabs als reines DOM. Strukturklassen wie in der
 * Theme-Doku (`workspace-tabs`, `workspace-tab-header`, `workspace-tab-container`), damit Themes
 * greifen (Bauplan 6.3); deshalb ohne View-Kapselung (Bauplan 4.1, Regel 5). Die Tab-Köpfe selbst
 * sind reines DOM aus API v2, weil Plugins sie verändern; die Gruppe hört nur auf ihre Ereignisse.
 *
 * In der neuen Oberfläche zeigt sie den Pfad des offenen Tabs: Spalten nebeneinander, die übrigen
 * Tabs als Streifen daneben. Welche das sind, entscheidet der Workspace nach der Breite von hier.
 *
 * Tabs lassen sich ziehen (Bauplan 5, P1): in der Leiste umsortieren, in eine andere Gruppe legen,
 * an den Rand eines Bereichs zum Teilen und aus dem Fenster heraus in ein eigenes Fenster. Das
 * Kontextmenü bietet dieselben Wege ohne Ziehen. Native Drag-and-drop statt Angular CDK, weil
 * Tabs zwischen Hauptfenster und Popouts wandern; die Ereignisse kommen von jedem Fenster.
 */
@Component({
  selector: 'my-tab-group',
  imports: [LeafSlot, TabHeaderSlot, TrailStrips, WindowControlsInset],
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
  private readonly area = viewChild.required<ElementRef<HTMLElement>>('area');

  /** Einfügeposition in der Leiste, solange ein Tab darüber schwebt. */
  protected readonly dropIndex = signal<number | null>(null);
  /** Ablagezone über dem Inhalt, solange ein Tab darüber schwebt. */
  protected readonly dropZone = signal<DropZone | null>(null);

  protected readonly leafIds = computed(() => this.group().leaves.map((leaf) => leaf.id));
  protected readonly trail = computed(() => this.group().trail);
  protected readonly hasColumns = computed(() => (this.trail()?.columns.length ?? 0) > 1);
  /** Anteil der linken Spalte an der Breite beider. */
  protected readonly columnShare = signal(0.5);
  protected readonly containsActiveLeaf = computed(() =>
    this.group().leaves.some((leaf) => leaf.active),
  );

  constructor() {
    // Die Einfügemarke sitzt an den Köpfen, die Angular nicht selbst zeichnet.
    effect(() => this.markDropPosition(this.dropIndex(), this.leafIds()));
    effect((onCleanup) => this.keepHeaderVisible(this.group().current, onCleanup));
    // Im Capture-Schritt, damit Views wie der Editor einen gezogenen Tab nicht als Text ablegen.
    afterNextRender(() => {
      this.listenForContentDrops();
      this.reportWidth();
    });
  }

  /**
   * Rollt den Kopf des sichtbaren Tabs ganz ins Bild, etwa wenn ein Plugin seine Ansicht in einer
   * vollen Seitenleiste öffnet; auch später, denn den Titel bekommt er erst mit der View. Von Hand
   * gerechnet: `scrollIntoView` bewegte auch die Fläche darum.
   */
  private keepHeaderVisible(id: string | null, onCleanup: (cleanup: () => void) => void): void {
    const header = id ? this.session.workspace()?.getLeafById(id)?.tabHeader.el : null;
    const view = header?.ownerDocument.defaultView;
    if (!header || !view?.ResizeObserver) return;
    const list = this.headerList().nativeElement;
    const observer = new view.ResizeObserver(() => {
      if (!list.contains(header)) return;
      const outer = list.getBoundingClientRect();
      const inner = header.getBoundingClientRect();
      if (inner.right > outer.right) list.scrollLeft += inner.right - outer.right;
      else if (inner.left < outer.left) list.scrollLeft -= outer.left - inner.left;
    });
    observer.observe(header);
    onCleanup(() => observer.disconnect());
  }

  /** Ein Klick irgendwo auf den Kopf zeigt den Tab, der Schließen-Knopf schließt ihn. */
  protected clickHeader(event: MouseEvent): void {
    const leaf = this.leafOfEvent(event);
    if (!leaf) return;
    if (leaf.tabHeader.closeEl.contains(event.target as Node)) leaf.detach();
    else leaf.workspace.setActiveLeaf(leaf);
  }

  /** Öffnet einen Streifen; der Fokus geht mit, denn der Knopf verschwindet dabei. */
  protected clickStrip(event: MouseEvent): void {
    const leaf = this.leafOfEvent(event);
    if (!leaf) return;
    leaf.workspace.setActiveLeaf(leaf);
    leaf.tabHeader.titleEl.focus();
  }

  /** Die mittlere Maustaste schließt. */
  protected auxClickHeader(event: MouseEvent): void {
    if (event.button === 1) this.leafOfEvent(event)?.detach();
  }

  protected openLeafMenu(event: MouseEvent): void {
    const workbench = this.session.workbench();
    const leaf = this.leafOfEvent(event);
    if (!workbench || !leaf) return;
    const report = (error: unknown) => this.session.error.set(String(error));
    const menu = createLeafMenu(
      leaf.workspace,
      leaf,
      workbench.icons,
      report,
      workbench.bookmarks,
      leafMenuItems(workbench, leaf),
    );
    const path = leaf.getViewState().state?.['file'];
    const file = typeof path === 'string' ? this.session.vault()?.getFile(path) : null;
    if (file) workbench.fileMenus.contribute(menu, { entry: file, source: 'tab-header', leaf });
    menu.showAtMouseEvent(event);
  }

  protected startDrag(event: DragEvent): void {
    const leaf = this.leafOfEvent(event);
    if (leaf) this.drag.start(event, leaf.id);
  }

  /** Außerhalb jedes Fensters losgelassen: Der Tab bekommt ein eigenes Fenster. */
  protected endDrag(event: DragEvent): void {
    this.drag.end();
    const view = (event.target as Node | null)?.ownerDocument?.defaultView;
    const leaf = this.leafOfEvent(event);
    if (!view || !leaf || !droppedOutside(event, view)) return;
    leaf.workspace.moveLeafToWindow(leaf, {
      x: event.screenX,
      y: event.screenY,
      width: Math.max(400, Math.round(view.innerWidth * 0.6)),
      height: Math.max(300, Math.round(view.innerHeight * 0.6)),
    });
  }

  /** Der Tab, zu dessen Kopf oder Streifen das Ziel eines Ereignisses gehört. */
  private leafOfEvent(event: Event): WorkspaceLeaf | null {
    // Ohne `instanceof`: Popouts haben eigene Konstruktoren, und Textknoten haben kein `closest`.
    const target = event.target as Node | null;
    const el = target && 'closest' in target ? (target as Element) : target?.parentElement;
    const id = el?.closest<HTMLElement>('.workspace-tab-header, .mycel-trail-strip')?.dataset[
      'leafId'
    ];
    return id ? (this.session.workspace()?.getLeafById(id) ?? null) : null;
  }

  private markDropPosition(index: number | null, ids: readonly string[]): void {
    const workspace = this.session.workspace();
    ids.forEach((id, position) => {
      const classes = workspace?.getLeafById(id)?.tabHeader.el.classList;
      classes?.toggle('is-drop-before', index === position);
      classes?.toggle('is-drop-after', position === ids.length - 1 && index === ids.length);
    });
  }

  protected dragOverHeaders(event: DragEvent): void {
    if (!this.drag.draggedLeaf(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.dropIndex.set(this.dropIndexOf(event));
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

  /** Einfügeposition unter allen Tabs; Köpfe von Streifen sind ausgeblendet und zählen nicht. */
  private dropIndexOf(event: DragEvent): number {
    const headers = [
      ...this.headerList().nativeElement.querySelectorAll<HTMLElement>(
        `:scope > .workspace-tab-header:not(.${TRAIL_STRIP_CLASS})`,
      ),
    ];
    const next = headers[dropIndexAt(headers, event.clientX)]?.dataset['leafId'];
    return next ? this.leafIds().indexOf(next) : this.leafIds().length;
  }

  /** Die Breite entscheidet, wie viele Spalten eines Pfads nebeneinander passen. */
  private reportWidth(): void {
    const el = this.area().nativeElement;
    // Der Beobachter gehört zum Fenster des Elements, siehe `WindowControlsInset`.
    const view = el.ownerDocument.defaultView;
    if (!view?.ResizeObserver) return;
    const observer = new view.ResizeObserver(() => {
      const width = Math.round(el.getBoundingClientRect().width);
      if (width > 0) this.session.workspace()?.setTabsWidth(this.group().id, width);
    });
    observer.observe(el);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  /** Zieht die Grenze zwischen den beiden Spalten; ein Doppelklick macht sie gleich breit. */
  protected startColumnResize(event: PointerEvent): void {
    const handle = event.currentTarget as HTMLElement;
    const { left, width } = this.content().nativeElement.getBoundingClientRect();
    if (width === 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('is-dragging');
    const smallest = Math.min(0.5, MIN_TRAIL_COLUMN_PX / width);
    const move = (moveEvent: PointerEvent) => {
      const share = (moveEvent.clientX - left) / width;
      this.columnShare.set(Math.max(smallest, Math.min(1 - smallest, share)));
    };
    const stop = () => {
      handle.classList.remove('is-dragging');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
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
