import type { VaultFile } from '@mycel/core';
import {
  addNode,
  boundingBox,
  centerOf,
  connectNodes,
  containsPoint,
  createCanvasId,
  edgeCurve,
  EMPTY_CANVAS,
  extractFragment,
  groupNodes,
  insertFragment,
  intersects,
  moveNodes,
  OPPOSITE_SIDE,
  parseCanvas,
  pointOnCurve,
  removeElements,
  setColor,
  snapTo,
  updateEdge,
  updateNode,
  type CanvasColorValue,
  type CanvasDocument,
  type CanvasEdge,
  type CanvasHistory,
  type CanvasNode,
  type CanvasPoint,
  type CanvasSide,
} from '@mycel/core/canvas';
import type { HoverParent } from '../hover/hover-links';
import type { Keymap } from '../keymap/keymap';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import { showNotice, type NoticeHandle } from '../notice/notice';
import {
  fitCamera,
  toScreen,
  toWorld,
  visibleRect,
  zoomAt,
  type CanvasCamera,
  type CanvasSize,
} from './canvas-camera';
import { CanvasChrome, type CanvasSelectionInfo } from './canvas-chrome';
import { askForText, CanvasFilePrompt } from './canvas-dialogs';
import { CanvasEdgeLayer } from './canvas-edge-layer';
import { handleCanvasKey } from './canvas-keyboard';
import { openCanvasMenu } from './canvas-menus';
import { canvasOpenMode, CanvasNodeView, isSafeUrl, type CanvasNodeHost } from './canvas-node-view';
import { CanvasPointer } from './canvas-pointer';

export interface CanvasBoardOptions {
  readonly parentEl: HTMLElement;
  readonly renderer: MarkdownRenderService;
  readonly keymap: Keymap;
  readonly history: CanvasHistory;
  readonly hoverParent: HoverParent;
  /** Pfad des Canvas. */
  sourcePath(): string;
  /** Der Verlauf hat einen neuen Stand; speichern. */
  onChange(): void;
  onSave(): void;
}

/** Weite des Rasters in Weltkoordinaten. */
export const GRID = 20;

/** Größen neuer Karten. */
export const NEW_NODE_SIZE = {
  text: { width: 260, height: 140 },
  file: { width: 400, height: 400 },
  link: { width: 320, height: 140 },
  group: { width: 400, height: 300 },
} as const;

/** So weit außerhalb des Sichtbaren werden Karten schon gerendert, in Bildschirmpunkten. */
const RENDER_MARGIN = 400;

/** Ebenen im Canvas; die Zahlen lassen Platz für die Reihenfolge innerhalb einer Ebene. */
const CARD_LAYER = 20_000;
const SELECTED_LAYER = 100_000;

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Die Oberfläche eines Canvas (Bauplan 5, P4) als reines DOM mit den Klassen, die Themes kennen:
 * `.canvas-wrapper > .canvas` mit Karten und Verbindungen. Das Dokument gehört dem Verlauf; jede
 * Änderung geht über {@link commit}, damit Rückgängig und Speichern sie sehen.
 *
 * Bedienung, bewusst anders als im Vorbild: Ziehen auf dem Hintergrund verschiebt die Ansicht,
 * mit Umschalt oder Strg zieht es einen Auswahlrahmen auf. Löschen fragt nicht, sondern bietet
 * Rückgängig an.
 */
export class CanvasBoard {
  readonly wrapperEl: HTMLElement;
  readonly canvasEl: HTMLElement;
  readonly edges: CanvasEdgeLayer;
  readonly marqueeEl: HTMLElement;
  private readonly chrome: CanvasChrome;
  private readonly pointer: CanvasPointer;
  private readonly errorEl: HTMLElement;
  private readonly views = new Map<string, CanvasNodeView>();
  private readonly nodeHost: CanvasNodeHost;
  private selected = new Set<string>();
  private camera_: CanvasCamera = { x: 0, y: 0, zoom: 1 };
  private snap = true;
  private editingId: string | null = null;
  private inlineEl: HTMLElement | null = null;
  /** Zwischenstand während des Ziehens; erst beim Loslassen kommt er in den Verlauf. */
  private draft: CanvasDocument | null = null;
  /** Einpassen, sobald die Ansicht eine Größe hat. */
  private pendingFit = true;
  private observer: ResizeObserver | null = null;
  private notice: NoticeHandle | null = null;
  private broken = false;
  private disposed = false;
  /** Letzte Zeigerposition in Weltkoordinaten, als Ziel beim Einfügen. */
  pointerAt: CanvasPoint | null = null;

  constructor(readonly options: CanvasBoardOptions) {
    const document = options.parentEl.ownerDocument;
    this.wrapperEl = document.createElement('div');
    this.wrapperEl.className = 'canvas-wrapper';
    this.wrapperEl.tabIndex = 0;
    this.wrapperEl.setAttribute('role', 'application');
    this.wrapperEl.setAttribute(
      'aria-label',
      'Canvas. Tab wählt Karten, Eingabe bearbeitet, Pfeiltasten verschieben.',
    );
    this.canvasEl = document.createElement('div');
    this.canvasEl.className = 'canvas';
    this.edges = new CanvasEdgeLayer(this.canvasEl);
    this.marqueeEl = document.createElement('div');
    this.marqueeEl.className = 'canvas-selection';
    this.marqueeEl.hidden = true;
    this.canvasEl.append(this.marqueeEl);
    this.errorEl = document.createElement('div');
    this.errorEl.className = 'canvas-error';
    this.errorEl.setAttribute('role', 'alert');
    this.errorEl.hidden = true;
    this.wrapperEl.append(this.canvasEl, this.errorEl);
    options.parentEl.append(this.wrapperEl);

    this.nodeHost = {
      renderer: options.renderer,
      hoverParent: options.hoverParent,
      sourcePath: () => options.sourcePath(),
      setText: (id, text) =>
        this.commit(updateNode(this.history.document, id, { text }), `text:${id}`),
      chooseFile: (id) => this.chooseFile((file) => this.replaceFile(id, file)),
      createMissingFile: (path) => void this.createMissingFile(path),
      openLink: (linktext, sourcePath, event) => this.openLink(linktext, sourcePath, event),
      report: (error) => this.report(error),
    };

    this.chrome = new CanvasChrome(this.wrapperEl, options.renderer.icons, {
      zoomIn: () => this.zoomBy(1.25),
      zoomOut: () => this.zoomBy(0.8),
      resetZoom: () => this.zoomBy(1 / this.camera.zoom),
      zoomToFit: () => this.zoomToFit(),
      undo: () => this.undo(),
      redo: () => this.redo(),
      toggleSnap: () => this.toggleSnap(),
      addTextCard: () => this.addTextCard(),
      addFileCard: () => this.addFileCard(),
      addLinkCard: () => void this.addLinkCard(),
      addGroup: () => this.addGroup(),
      setColor: (color) => this.colorSelection(color),
      editSelection: () => this.activateSelection(),
      duplicateSelection: () => this.duplicateSelection(),
      groupSelection: () => this.groupSelection(),
      removeSelection: () => this.removeSelection(),
    });

    this.pointer = new CanvasPointer(this);
    this.wrapperEl.addEventListener('keydown', (event) => handleCanvasKey(this, event));
    this.wrapperEl.addEventListener('keyup', (event) => {
      if (event.key === ' ') this.setSpaceHeld(false);
    });
    this.wrapperEl.addEventListener('contextmenu', (event) => openCanvasMenu(this, event));
    this.wrapperEl.addEventListener('copy', (event) => this.copy(event, false));
    this.wrapperEl.addEventListener('cut', (event) => this.copy(event, true));
    this.wrapperEl.addEventListener('paste', (event) => this.paste(event));
    this.observeSize();
  }

  get history(): CanvasHistory {
    return this.options.history;
  }

  /** Das gezeigte Dokument: der Stand aus dem Verlauf oder der Zwischenstand beim Ziehen. */
  get shown(): CanvasDocument {
    return this.draft ?? this.history.document;
  }

  get selection(): ReadonlySet<string> {
    return this.selected;
  }

  get camera(): CanvasCamera {
    return this.camera_;
  }

  get isReadOnly(): boolean {
    return this.broken;
  }

  get isSnapping(): boolean {
    return this.snap;
  }

  /** Die ID der Textkarte, in der gerade geschrieben wird. */
  get editing(): string | null {
    return this.editingId;
  }

  node(id: string): CanvasNode | null {
    return this.shown.nodes.find((node) => node.id === id) ?? null;
  }

  edge(id: string): CanvasEdge | null {
    return this.shown.edges.find((edge) => edge.id === id) ?? null;
  }

  view(id: string): CanvasNodeView | null {
    return this.views.get(id) ?? null;
  }

  /**
   * Ein neues Dokument liegt im Verlauf, etwa eine andere Datei: Ansicht neu aufbauen. Mit
   * `keepView` bleibt der Ausschnitt, etwa nach einer Änderung von außen.
   */
  load(keepView = false): void {
    this.reset();
    this.broken = false;
    this.errorEl.hidden = true;
    this.wrapperEl.classList.remove('is-broken');
    if (!keepView) this.pendingFit = true;
    this.render();
    this.fitIfPending();
  }

  /** Die Datei ließ sich nicht lesen: Fehler zeigen und nichts bearbeiten lassen. */
  showError(message: string): void {
    this.reset();
    this.broken = true;
    this.wrapperEl.classList.add('is-broken');
    this.errorEl.textContent = message;
    this.errorEl.hidden = false;
    this.render();
  }

  render(): void {
    const canvas = this.broken ? EMPTY_CANVAS : this.shown;
    const kept = new Set<string>();
    canvas.nodes.forEach((node, index) => {
      kept.add(node.id);
      let view = this.views.get(node.id);
      if (view && view.node.type !== node.type) {
        view.destroy();
        view = undefined;
      }
      if (!view) {
        view = new CanvasNodeView(this.wrapperEl.ownerDocument, node, this.nodeHost);
        this.views.set(node.id, view);
        this.canvasEl.append(view.el);
      } else if (view.node !== node) {
        view.update(node);
      }
      const selected = this.selected.has(node.id);
      view.el.classList.toggle('is-selected', selected);
      view.el.classList.toggle('is-focused', selected && this.selected.size === 1);
      // Reihenfolge über Ebenen statt durch Umhängen: Ein verschobener Editor verlöre den Fokus.
      const layer = node.type === 'group' ? 0 : CARD_LAYER + (selected ? SELECTED_LAYER : 0);
      view.el.style.zIndex = String(layer + index);
    });
    for (const [id, view] of this.views) {
      if (kept.has(id)) continue;
      if (this.editingId === id) this.editingId = null;
      view.destroy();
      this.views.delete(id);
    }
    this.edges.render(canvas, this.selected);
    this.updateVisibility();
    this.updateChrome();
  }

  /** Übernimmt eine Änderung in den Verlauf und speichert sie. */
  commit(next: CanvasDocument, mergeKey: string | null = null): void {
    if (this.broken) return;
    const changed = this.history.apply(next, mergeKey);
    this.draft = null;
    this.render();
    if (changed) this.options.onChange();
  }

  /**
   * Übernimmt Änderungen von außen in alle Stände des Verlaufs. Ein laufendes Ziehen bricht ab,
   * denn es ginge vom alten Stand aus und nähme sie zurück; dasselbe gilt für eine Karte in
   * Bearbeitung, deren Text sich geändert hat.
   */
  rewrite(change: (canvas: CanvasDocument) => CanvasDocument): void {
    this.pointer.cancel();
    this.draft = null;
    const editing = this.editingId === null ? null : this.node(this.editingId);
    this.history.rewrite(change);
    const after = editing && this.node(editing.id);
    if (editing && (after?.type !== 'text' || after.text !== editing['text'])) this.endEdit(false);
    this.render();
  }

  setDraft(draft: CanvasDocument | null): void {
    this.draft = draft;
    this.render();
  }

  select(ids: Iterable<string>): void {
    this.selected = new Set(ids);
    this.history.seal();
    this.render();
  }

  toggleSelected(id: string): void {
    const next = new Set(this.selected);
    if (!next.delete(id)) next.add(id);
    this.select(next);
  }

  selectAll(): void {
    this.select(this.history.document.nodes.map((node) => node.id));
  }

  // Ausschnitt

  viewport(): CanvasSize | null {
    const { clientWidth: width, clientHeight: height } = this.wrapperEl;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  screenPoint(event: { readonly clientX: number; readonly clientY: number }): CanvasPoint {
    const rect = this.wrapperEl.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  worldPoint(event: { readonly clientX: number; readonly clientY: number }): CanvasPoint {
    return toWorld(this.camera, this.screenPoint(event));
  }

  /** Die Mitte des Sichtbaren in Weltkoordinaten. */
  center(): CanvasPoint {
    const size = this.viewport() ?? { width: 0, height: 0 };
    return toWorld(this.camera, { x: size.width / 2, y: size.height / 2 });
  }

  setCamera(camera: CanvasCamera): void {
    this.camera_ = camera;
    this.pendingFit = false;
    this.applyCamera();
  }

  panBy(dx: number, dy: number): void {
    this.setCamera({ ...this.camera, x: this.camera.x + dx, y: this.camera.y + dy });
  }

  /** Zoomt um `factor`; ohne Punkt um die Mitte der Ansicht. */
  zoomBy(factor: number, at?: CanvasPoint): void {
    const size = this.viewport() ?? { width: 0, height: 0 };
    this.setCamera(zoomAt(this.camera, at ?? { x: size.width / 2, y: size.height / 2 }, factor));
  }

  zoomToFit(): void {
    const size = this.viewport();
    if (!size) {
      this.pendingFit = true;
      return;
    }
    this.setCamera(fitCamera(boundingBox(this.shown.nodes), size));
  }

  /** Rückt eine Karte in die Mitte, falls sie nicht zu sehen ist. */
  reveal(id: string): void {
    const node = this.node(id);
    const size = this.viewport();
    if (!node || !size) return;
    if (intersects(visibleRect(this.camera, size, -40), node)) return;
    const middle = centerOf(node);
    this.setCamera({
      zoom: this.camera.zoom,
      x: size.width / 2 - middle.x * this.camera.zoom,
      y: size.height / 2 - middle.y * this.camera.zoom,
    });
  }

  /** Leertaste gehalten: Ziehen verschiebt überall die Ansicht. */
  setSpaceHeld(held: boolean): void {
    this.pointer.setSpaceHeld(held);
  }

  toggleSnap(): void {
    this.snap = !this.snap;
    this.updateChrome();
  }

  // Neue Karten

  addTextCard(at?: CanvasPoint): void {
    const id = this.insert({ type: 'text', text: '' }, 'text', at);
    if (id) this.edit(id);
  }

  addFileCard(at?: CanvasPoint): void {
    this.chooseFile((file) => this.insertFile(file.path, at));
  }

  insertFile(path: string, at?: CanvasPoint): void {
    if (this.insert({ type: 'file', file: path }, 'file', at)) this.focus();
  }

  async addLinkCard(at?: CanvasPoint): Promise<void> {
    const url = await askForText({
      document: this.wrapperEl.ownerDocument,
      keymap: this.options.keymap,
      title: 'Weblink hinzufügen',
      placeholder: 'https://…',
      submitLabel: 'Hinzufügen',
    });
    if (url && !this.disposed) {
      this.insertLink(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`, at);
    }
    this.focus();
  }

  insertLink(url: string, at?: CanvasPoint): void {
    this.insert({ type: 'link', url }, 'link', at);
  }

  insertText(text: string, at?: CanvasPoint): void {
    this.insert({ type: 'text', text }, 'text', at);
  }

  /** Um die Auswahl eine Gruppe legen oder, ohne Auswahl, eine leere anlegen. */
  addGroup(at?: CanvasPoint): void {
    if (!at && this.selectedNodes().length > 0) {
      this.groupSelection();
      return;
    }
    this.insert({ type: 'group' }, 'group', at);
    this.focus();
  }

  groupSelection(): void {
    const ids = new Set(this.selectedNodes().map((node) => node.id));
    const id = createCanvasId();
    const next = groupNodes(this.history.document, ids, id);
    if (next === this.history.document) return;
    this.selected = new Set([id]);
    this.commit(next);
    this.focus();
  }

  // Bearbeiten

  edit(id: string): void {
    const view = this.views.get(id);
    if (!view || view.node.type !== 'text' || this.broken) return;
    if (this.editingId !== null && this.editingId !== id) this.endEdit(false);
    this.select([id]);
    this.reveal(id);
    this.editingId = id;
    view.startEdit({
      onChange: (text) => this.nodeHost.setText(id, text),
      onDone: (focus) => this.endEdit(focus),
      onSave: () => this.options.onSave(),
    });
    this.updateChrome();
  }

  endEdit(focus: boolean): void {
    const id = this.editingId;
    if (id === null) return;
    this.editingId = null;
    this.history.seal();
    this.views.get(id)?.endEdit();
    this.updateChrome();
    if (focus) this.focus();
  }

  /** Eingabe auf einer Karte oder Verbindung: bearbeiten bzw. öffnen. */
  activate(id: string, event?: MouseEvent | KeyboardEvent): void {
    if (this.edge(id)) {
      this.editEdgeLabel(id);
      return;
    }
    const node = this.node(id);
    if (!node) return;
    switch (node.type) {
      case 'text':
        this.edit(id);
        break;
      case 'file':
        this.openLink(
          `${node.file}${node.subpath ?? ''}`,
          this.options.sourcePath(),
          event ?? null,
        );
        break;
      case 'link':
        if (isSafeUrl(node.url)) {
          this.wrapperEl.ownerDocument.defaultView?.open(node.url.trim(), '_blank', 'noopener');
        }
        break;
      case 'group':
        this.editGroupLabel(id);
        break;
    }
  }

  activateSelection(): void {
    const [id] = this.selected;
    if (id !== undefined && this.selected.size === 1) this.activate(id);
  }

  editGroupLabel(id: string): void {
    const node = this.node(id);
    if (node?.type !== 'group') return;
    this.askInline(
      { x: node.x + 80, y: node.y - 14 },
      node.label ?? '',
      'Name der Gruppe',
      (label) => this.commit(updateNode(this.history.document, id, { label: label || undefined })),
    );
  }

  editEdgeLabel(id: string): void {
    const edge = this.edge(id);
    const from = edge && this.node(edge.fromNode);
    const to = edge && this.node(edge.toNode);
    if (!edge || !from || !to) return;
    const middle = pointOnCurve(edgeCurve(edge, from, to), 0.5);
    this.askInline(middle, edge.label ?? '', 'Beschriftung der Verbindung', (label) =>
      this.commit(updateEdge(this.history.document, id, { label: label || undefined })),
    );
  }

  connect(
    from: { readonly node: string; readonly side: CanvasSide },
    to: { readonly node: string; readonly side: CanvasSide },
  ): void {
    this.commit(connectNodes(this.history.document, from, to));
  }

  /** Neue Textkarte am Ende einer ins Leere gezogenen Verbindung. */
  addConnectedCard(from: { readonly node: string; readonly side: CanvasSide }, at: CanvasPoint) {
    const side = OPPOSITE_SIDE[from.side];
    const { width, height } = NEW_NODE_SIZE.text;
    const x = side === 'left' ? at.x : side === 'right' ? at.x - width : at.x - width / 2;
    const y = side === 'top' ? at.y : side === 'bottom' ? at.y - height : at.y - height / 2;
    const id = createCanvasId();
    const added = addNode(this.history.document, {
      id,
      type: 'text',
      text: '',
      x: this.snapped(x),
      y: this.snapped(y),
      width,
      height,
    });
    this.commit(connectNodes(added, from, { node: id, side }));
    this.edit(id);
  }

  colorSelection(color: CanvasColorValue | undefined): void {
    this.commit(setColor(this.history.document, this.selected, color));
  }

  duplicateSelection(): void {
    const fragment = extractFragment(this.history.document, this.selected);
    const result = insertFragment(this.history.document, fragment, {
      offset: { x: 2 * GRID, y: 2 * GRID },
    });
    if (result.ids.size === 0) return;
    this.selected = new Set(result.ids);
    this.commit(result.document);
  }

  /** Verschiebt die Auswahl um Rasterschritte, mit den Pfeiltasten. */
  nudge(dx: number, dy: number): void {
    const ids = new Set(this.selectedNodes().map((node) => node.id));
    if (ids.size === 0) return;
    this.commit(moveNodes(this.history.document, ids, dx, dy), 'nudge');
    const [first] = ids;
    if (first !== undefined) this.reveal(first);
  }

  /** Entfernt die Auswahl sofort und bietet Rückgängig an (Leitlinie „Rückgängig statt Rückfrage“). */
  removeSelection(): void {
    if (this.selected.size === 0 || this.broken) return;
    this.endEdit(false);
    const before = this.history.document;
    const after = removeElements(before, this.selected);
    if (after === before) return;
    const nodes = before.nodes.filter((node) => !after.nodes.includes(node));
    const edges = before.edges.filter((edge) => !after.edges.includes(edge));
    this.selected = new Set();
    this.commit(after);
    this.focus();
    const what =
      nodes.length === 0
        ? edges.length === 1
          ? 'Verbindung entfernt.'
          : `${edges.length} Verbindungen entfernt.`
        : nodes.length === 1
          ? 'Karte entfernt.'
          : `${nodes.length} Karten entfernt.`;
    this.notice?.hide();
    this.notice = showNotice(this.wrapperEl.ownerDocument, what, {
      action: { label: 'Rückgängig', run: () => this.restore(before, after, nodes, edges) },
    });
  }

  undo(): void {
    this.endEdit(false);
    if (this.broken || !this.history.undo()) return;
    this.afterHistoryStep();
  }

  redo(): void {
    this.endEdit(false);
    if (this.broken || !this.history.redo()) return;
    this.afterHistoryStep();
  }

  /** Eine Datei des Vaults hat sich geändert, ist neu oder weg: betroffene Karten neu zeichnen. */
  fileChanged(path: string): void {
    for (const view of this.views.values()) view.refreshFile(path);
  }

  refreshLinks(): void {
    for (const view of this.views.values()) view.refreshLinks();
  }

  focus(): void {
    this.wrapperEl.focus({ preventScroll: true });
  }

  snapped(value: number, free = false): number {
    return this.snap && !free ? snapTo(value, GRID) : Math.round(value);
  }

  /** Die oberste Karte unter einem Punkt; Gruppen nur, wo keine Karte liegt (die kleinste). */
  nodeAt(point: CanvasPoint, except?: string): CanvasNode | null {
    const hits = this.shown.nodes.filter(
      (node) => node.id !== except && containsPoint(node, point),
    );
    const card = hits.filter((node) => node.type !== 'group').at(-1);
    return card ?? hits.sort((a, b) => a.width * a.height - b.width * b.height)[0] ?? null;
  }

  report(error: unknown): void {
    console.error('Canvas:', error);
    showNotice(this.wrapperEl.ownerDocument, `Canvas: ${errorText(error)}`);
  }

  /** Nach dem Wechsel in ein anderes Fenster, etwa ein Popout. */
  onDocumentChange(): void {
    this.endEdit(false);
    this.observeSize();
  }

  dispose(): void {
    this.disposed = true;
    this.reset();
    this.observer?.disconnect();
    this.pointer.cancel();
    this.notice?.hide();
    this.wrapperEl.remove();
  }

  private selectedNodes(): CanvasNode[] {
    return this.history.document.nodes.filter((node) => this.selected.has(node.id));
  }

  private reset(): void {
    this.editingId = null;
    this.draft = null;
    this.selected = new Set();
    this.inlineEl?.remove();
    this.inlineEl = null;
    for (const view of this.views.values()) view.destroy();
    this.views.clear();
    this.edges.clear();
    this.marqueeEl.hidden = true;
  }

  private insert(
    content: Readonly<Record<string, unknown>> & { readonly type: CanvasNode['type'] },
    size: keyof typeof NEW_NODE_SIZE,
    at: CanvasPoint | undefined,
  ): string | null {
    if (this.broken) return null;
    this.endEdit(false);
    const { width, height } = NEW_NODE_SIZE[size];
    const middle = at ?? this.center();
    let x = this.snapped(middle.x - width / 2);
    let y = this.snapped(middle.y - height / 2);
    // Ohne Zeigerziel nicht genau auf eine vorhandene Karte legen.
    while (!at && this.history.document.nodes.some((node) => node.x === x && node.y === y)) {
      x += 2 * GRID;
      y += 2 * GRID;
    }
    const id = createCanvasId();
    const node = { id, ...content, x, y, width, height } as unknown as CanvasNode;
    this.selected = new Set([id]);
    this.commit(addNode(this.history.document, node));
    return id;
  }

  private restore(
    before: CanvasDocument,
    after: CanvasDocument,
    nodes: readonly CanvasNode[],
    edges: readonly CanvasEdge[],
  ): void {
    if (this.disposed || this.broken) return;
    if (this.history.document === after) {
      this.undo();
      return;
    }
    // Seither wurde weitergearbeitet: nur das Entfernte zurückholen.
    const current = this.history.document;
    if (current === before) return;
    const ids = new Set(current.nodes.map((node) => node.id));
    const restored = nodes.filter((node) => !ids.has(node.id));
    for (const node of restored) ids.add(node.id);
    const known = new Set(current.edges.map((edge) => edge.id));
    this.commit({
      ...current,
      nodes: [...current.nodes, ...restored],
      edges: [
        ...current.edges,
        ...edges.filter(
          (edge) => !known.has(edge.id) && ids.has(edge.fromNode) && ids.has(edge.toNode),
        ),
      ],
    });
  }

  private afterHistoryStep(): void {
    const present = new Set(
      [...this.history.document.nodes, ...this.history.document.edges].map((item) => item.id),
    );
    this.selected = new Set([...this.selected].filter((id) => present.has(id)));
    this.render();
    this.options.onChange();
  }

  private chooseFile(choose: (file: VaultFile) => void): void {
    if (this.broken) return;
    void new CanvasFilePrompt(
      { document: this.wrapperEl.ownerDocument, keymap: this.options.keymap },
      this.options.renderer.vault,
      this.options.sourcePath(),
      (file) => {
        if (!this.disposed) choose(file);
      },
    ).open();
  }

  private replaceFile(id: string, file: VaultFile): void {
    this.commit(updateNode(this.history.document, id, { file: file.path, subpath: undefined }));
  }

  private async createMissingFile(path: string): Promise<void> {
    try {
      const vault = this.options.renderer.vault;
      if (!vault.getFile(path)) await vault.create(path, '');
    } catch (error) {
      this.report(error);
    }
  }

  private openLink(
    linktext: string,
    sourcePath: string,
    event: MouseEvent | KeyboardEvent | null,
  ): void {
    const opener = this.options.renderer.linkOpener;
    if (!opener) return;
    const mode = event ? canvasOpenMode(event) : 'tab';
    void Promise.resolve(opener(linktext, sourcePath, mode)).catch((error: unknown) =>
      this.report(error),
    );
  }

  /** Eingabefeld direkt im Canvas; Eingabe oder Verlassen übernimmt, Escape verwirft. */
  private askInline(
    at: CanvasPoint,
    value: string,
    label: string,
    submit: (value: string) => void,
  ): void {
    this.endEdit(false);
    this.inlineEl?.remove();
    const document = this.wrapperEl.ownerDocument;
    const wrapperEl = document.createElement('div');
    wrapperEl.className = 'canvas-inline-input';
    wrapperEl.style.transform = `translate(${at.x}px, ${at.y}px)`;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = value;
    input.placeholder = label;
    input.setAttribute('aria-label', label);
    wrapperEl.append(input);
    this.canvasEl.append(wrapperEl);
    this.inlineEl = wrapperEl;
    let closed = false;
    const finish = (accept: boolean, focus: boolean) => {
      if (closed) return;
      closed = true;
      const next = input.value.trim();
      const current = this.inlineEl === wrapperEl;
      if (current) this.inlineEl = null;
      wrapperEl.remove();
      if (current && accept && next !== value) submit(next);
      if (focus) this.focus();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      finish(event.key === 'Enter', true);
    });
    input.addEventListener('blur', () => finish(true, false));
    input.focus();
    input.select();
  }

  private copy(event: ClipboardEvent, cut: boolean): void {
    if (isTypingTarget(event.target) || !event.clipboardData) return;
    const fragment = extractFragment(this.history.document, this.selected);
    if (fragment.nodes.length === 0) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', JSON.stringify(fragment));
    if (cut) this.removeSelection();
  }

  /** Kopierte Karten, eine Adresse oder beliebiger Text aus der Zwischenablage. */
  private paste(event: ClipboardEvent): void {
    if (isTypingTarget(event.target) || this.broken) return;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (text.trim() === '') return;
    event.preventDefault();
    const at = this.pointerAt ?? this.center();
    const fragment = fragmentFrom(text);
    if (fragment) {
      const corner = { x: this.snapped(at.x), y: this.snapped(at.y) };
      const result = insertFragment(this.history.document, fragment, { at: corner });
      this.selected = new Set(result.ids);
      this.commit(result.document);
    } else if (isSafeUrl(text) && !/\s/.test(text.trim())) {
      this.insertLink(text.trim(), at);
    } else {
      this.insertText(text, at);
    }
  }

  private applyCamera(): void {
    const { x, y, zoom } = this.camera;
    this.canvasEl.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    this.wrapperEl.style.setProperty('--canvas-x', `${x}px`);
    this.wrapperEl.style.setProperty('--canvas-y', `${y}px`);
    this.wrapperEl.style.setProperty('--canvas-zoom', String(zoom));
    this.wrapperEl.classList.toggle('is-zoomed-out', zoom < 0.35);
    this.updateVisibility();
    this.updateChrome();
  }

  private updateVisibility(): void {
    const size = this.viewport();
    if (!size) {
      // Ohne Größenmeldung (Tests) gibt es keinen späteren Anlass: dann alles rendern.
      if (!this.observer) for (const view of this.views.values()) view.mount();
      return;
    }
    const visible = visibleRect(this.camera, size, RENDER_MARGIN);
    for (const view of this.views.values()) if (intersects(visible, view.node)) view.mount();
  }

  private updateChrome(): void {
    this.chrome.update({
      zoom: this.camera.zoom,
      canUndo: !this.broken && this.history.canUndo,
      canRedo: !this.broken && this.history.canRedo,
      snap: this.snap,
      empty: !this.broken && this.shown.nodes.length === 0,
    });
    this.chrome.showSelection(this.selectionInfo());
  }

  private selectionInfo(): CanvasSelectionInfo | null {
    if (this.broken || this.draft || this.editingId !== null || this.selected.size === 0) {
      return null;
    }
    const canvas = this.shown;
    const nodes = canvas.nodes.filter((node) => this.selected.has(node.id));
    const edges = canvas.edges.filter((edge) => this.selected.has(edge.id));
    let box = boundingBox(nodes);
    const [edge] = edges;
    if (!box && edge) {
      const from = this.node(edge.fromNode);
      const to = this.node(edge.toNode);
      if (!from || !to) return null;
      const middle = pointOnCurve(edgeCurve(edge, from, to), 0.5);
      box = { ...middle, width: 0, height: 0 };
    }
    if (!box) return null;
    const colors = new Set([...nodes, ...edges].map((item) => item.color));
    const only = nodes.length + edges.length === 1 ? (nodes[0] ?? edge) : undefined;
    const labels = {
      text: ['Bearbeiten', 'pencil'],
      file: ['Öffnen', 'external-link'],
      link: ['Im Browser öffnen', 'external-link'],
      group: ['Gruppe benennen', 'pencil'],
      edge: ['Beschriften', 'type'],
    } as const;
    const kind = only ? ('type' in only ? (only as CanvasNode).type : 'edge') : null;
    const [editLabel, editIcon] = kind ? labels[kind] : [null, ''];
    return {
      anchor: toScreen(this.camera, { x: box.x + box.width / 2, y: box.y }),
      color: colors.size === 1 ? [...colors][0] : undefined,
      editLabel,
      editIcon,
      hasNodes: nodes.length > 0,
    };
  }

  private fitIfPending(): void {
    if (this.pendingFit && this.viewport()) this.zoomToFit();
    else this.applyCamera();
  }

  private observeSize(): void {
    this.observer?.disconnect();
    const Observer = this.wrapperEl.ownerDocument.defaultView?.ResizeObserver;
    if (!Observer) {
      this.observer = null;
      return;
    }
    this.observer = new Observer(() => {
      if (this.pendingFit && this.viewport()) this.zoomToFit();
      else this.updateVisibility();
    });
    this.observer.observe(this.wrapperEl);
  }
}

/** Ob ein Ereignis aus einem Eingabefeld oder Editor kommt; dort gelten dessen eigene Tasten. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as Element | null;
  return !!el?.closest?.('input, textarea, select, .cm-editor, [contenteditable="true"]');
}

/** Kopierte Karten aus der Zwischenablage; `null`, wenn der Text etwas anderes ist. */
function fragmentFrom(text: string) {
  if (!text.trimStart().startsWith('{')) return null;
  try {
    const canvas = parseCanvas(text);
    return canvas.nodes.length > 0 ? { nodes: canvas.nodes, edges: canvas.edges } : null;
  } catch {
    return null;
  }
}
