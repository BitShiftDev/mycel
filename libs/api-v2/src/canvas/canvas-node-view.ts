import { parseLinktext, resolveSubpath, type LeafMode, type VaultFile } from '@mycel/core';
import {
  CANVAS_SIDES,
  type CanvasFileNode,
  type CanvasGroupNode,
  type CanvasLinkNode,
  type CanvasNode,
  type CanvasTextNode,
} from '@mycel/core/canvas';
import { t } from '@mycel/i18n';
import type { HoverParent } from '../hover/hover-links';
import { Keymap } from '../keymap/keymap';
import { MarkdownPreview } from '../markdown/markdown-preview';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import type { RenderChild } from '../markdown/post-processors';
import { toggleTaskInText } from '../markdown/toggle-task';
import { createCardEditor, type CardEditor, type CardEditorOptions } from './canvas-card-editor';
import { applyCanvasColor } from './canvas-colors';

/** Griffe zum Ändern der Größe, nach Himmelsrichtungen. */
export const RESIZE_DIRECTIONS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type ResizeDirection = (typeof RESIZE_DIRECTIONS)[number];

/** Nur diese Adressen werden anklickbar; die Datei kommt womöglich von jemand anderem. */
const SAFE_URL = /^(?:https?:\/\/|mailto:)/i;

export function isSafeUrl(url: string): boolean {
  return SAFE_URL.test(url.trim());
}

export interface CanvasNodeHost {
  readonly renderer: MarkdownRenderService;
  readonly hoverParent: HoverParent;
  /** Pfad des Canvas; Links in Textkarten gelten relativ dazu. */
  sourcePath(): string;
  /** Neuer Text einer Textkarte, etwa nach dem Abhaken einer Aufgabe. */
  setText(id: string, text: string): void;
  chooseFile(id: string): void;
  createMissingFile(path: string): void;
  openLink(linktext: string, sourcePath: string, event: MouseEvent): void;
  report(error: unknown): void;
}

/**
 * Eine Karte oder Gruppe als reines DOM mit der Struktur, die Themes kennen (Bauplan 6.3):
 * `.canvas-node > .canvas-node-container > .canvas-node-content`, dazu `.canvas-node-label` bzw.
 * `.canvas-group-label`. Den Inhalt rendert sie erst, wenn die Karte sichtbar wird.
 */
export class CanvasNodeView {
  readonly el: HTMLElement;
  readonly containerEl: HTMLElement;
  readonly contentEl: HTMLElement;
  readonly labelEl: HTMLElement;
  private mounted = false;
  /** Woraus der gezeigte Inhalt entstand; `null` erzwingt neues Rendern. */
  private shownKey: string | null = null;
  private preview: MarkdownPreview | null = null;
  /** Wofür die Vorschau gebaut ist; bleibt es dabei, behält sie Abschnitte und Rollposition. */
  private previewOf: string | null = null;
  /** Zeile der Notiz, mit der der gezeigte Ausschnitt einer Dateikarte beginnt. */
  private firstLine = 0;
  private children: RenderChild[] = [];
  private editor: CardEditor | null = null;
  /** Zählt Darstellungen; ein überholtes Lesen der Datei zeichnet nicht mehr. */
  private generation = 0;

  constructor(
    document: Document,
    public node: CanvasNode,
    private readonly host: CanvasNodeHost,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'canvas-node';
    this.el.dataset['nodeId'] = node.id;
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'canvas-node-container';
    this.contentEl = document.createElement('div');
    this.contentEl.className = 'canvas-node-content';
    this.containerEl.append(this.contentEl);
    this.labelEl = document.createElement('div');
    this.labelEl.className = node.type === 'group' ? 'canvas-group-label' : 'canvas-node-label';
    this.el.append(this.containerEl, this.labelEl);
    for (const direction of RESIZE_DIRECTIONS) {
      const resizer = document.createElement('div');
      resizer.className = 'canvas-node-resizer';
      resizer.dataset['resize'] = direction;
      this.el.append(resizer);
    }
    for (const side of CANVAS_SIDES) {
      const point = document.createElement('div');
      point.className = 'canvas-node-connection-point';
      point.dataset['side'] = side;
      point.title = t('canvas.dragToConnect');
      this.el.append(point);
    }
    const open = (event: MouseEvent) => this.onContentClick(event);
    this.contentEl.addEventListener('click', open, true);
    this.contentEl.addEventListener('auxclick', open, true);
    this.update(node);
  }

  get isEditing(): boolean {
    return this.editor !== null;
  }

  /** Übernimmt Lage, Farbe, Beschriftung und, wenn sichtbar, geänderten Inhalt. */
  update(node: CanvasNode): void {
    this.node = node;
    this.el.style.transform = `translate(${node.x}px, ${node.y}px)`;
    this.el.style.width = `${node.width}px`;
    this.el.style.height = `${node.height}px`;
    this.el.classList.toggle('canvas-node-group', node.type === 'group');
    this.el.dataset['nodeType'] = node.type;
    applyCanvasColor(this.el, node.color);
    this.el.setAttribute('aria-label', this.describe());
    this.updateLabel();
    if (this.mounted && !this.editor && this.shownKey !== this.contentKey()) this.render();
  }

  /** Rendert den Inhalt, falls noch nicht geschehen. */
  mount(): void {
    if (this.mounted) return;
    this.mounted = true;
    this.render();
  }

  /** Rendert neu, wenn die Karte eine dieser Dateien zeigt, etwa nach deren Änderung. */
  refreshFile(path: string): void {
    const node = this.node;
    const shows =
      (node.type === 'file' && node.file === path) ||
      (node.type === 'group' && node.background === path);
    if (!shows) return;
    this.shownKey = null;
    this.update(node);
  }

  /** Nach einem Index-Lauf: Links ohne Ziel neu markieren. */
  refreshLinks(): void {
    this.preview?.refreshLinks();
  }

  startEdit(options: Omit<CardEditorOptions, 'parentEl' | 'text' | 'icons'>): void {
    if (this.node.type !== 'text' || this.editor) return;
    this.mounted = true;
    this.clearContent();
    this.el.classList.add('is-editing');
    this.editor = createCardEditor({
      ...options,
      parentEl: this.contentEl,
      text: this.node.text,
      icons: this.host.renderer.icons,
    });
  }

  endEdit(): void {
    const editor = this.editor;
    if (!editor) return;
    this.editor = null;
    this.el.classList.remove('is-editing');
    editor.destroy();
    this.shownKey = null;
    this.render();
  }

  /** Ob ein Mausrad über `target` den Inhalt scrollt, statt das Canvas zu verschieben. */
  scrollsContent(target: Element): boolean {
    for (
      let el: Element | null = target;
      el && this.contentEl.contains(el);
      el = el.parentElement
    ) {
      if (el.scrollHeight > el.clientHeight + 1) return true;
    }
    return false;
  }

  destroy(): void {
    this.generation++;
    this.editor?.destroy();
    this.editor = null;
    this.clearContent();
    this.el.remove();
  }

  private describe(): string {
    const node = this.node;
    switch (node.type) {
      case 'text':
        return t('canvas.textCardNamed', { text: node.text.split('\n')[0]?.slice(0, 80) ?? '' });
      case 'file':
        return t('canvas.fileCardNamed', { path: node.file });
      case 'link':
        return t('canvas.linkNamed', { url: node.url });
      case 'group':
        return t('canvas.groupNamed', { name: node.label ?? t('canvas.unnamed') });
    }
  }

  private updateLabel(): void {
    const node = this.node;
    let text = '';
    if (node.type === 'group') text = node.label ?? '';
    if (node.type === 'file') {
      const name = node.file.slice(node.file.lastIndexOf('/') + 1).replace(/\.md$/i, '');
      text = `${name}${node.subpath ? ` › ${node.subpath.replace(/^#\^?/, '')}` : ''}`;
    }
    // Eine Gruppe ohne Namen bleibt am Platzhalter greifbar.
    this.labelEl.classList.toggle('is-placeholder', node.type === 'group' && text === '');
    this.labelEl.textContent = node.type === 'group' && text === '' ? t('canvas.group') : text;
    this.labelEl.hidden = node.type !== 'group' && text === '';
    this.labelEl.title = node.type === 'file' ? t('canvas.openNamed', { path: node.file }) : '';
  }

  private contentKey(): string {
    const node = this.node;
    switch (node.type) {
      case 'text':
        return `text:${node.text}`;
      case 'file':
        return `file:${node.file}\n${node.subpath ?? ''}`;
      case 'link':
        return `link:${node.url}`;
      case 'group':
        return `group:${node.background ?? ''}\n${node.backgroundStyle ?? ''}`;
    }
  }

  private render(): void {
    const node = this.node;
    this.shownKey = this.contentKey();
    this.generation++;
    if (!this.preview || this.previewOf !== this.previewKey()) this.clearContent();
    const task = this.renderContent(node);
    task?.catch((error: unknown) => this.host.report(error));
  }

  private renderContent(node: CanvasNode): Promise<void> | null {
    switch (node.type) {
      case 'text':
        return this.renderText(node);
      case 'file':
        return this.renderFile(node);
      case 'link':
        this.renderLink(node);
        return null;
      case 'group':
        return this.renderGroup(node);
    }
  }

  private renderText(node: CanvasTextNode): Promise<void> {
    this.preview ??= this.createPreview((line) => {
      const current = this.node;
      if (current.type === 'text') {
        this.host.setText(current.id, toggleTaskInText(current.text, line));
      }
    });
    return this.preview.set(node.text, this.host.sourcePath());
  }

  private async renderFile(node: CanvasFileNode): Promise<void> {
    const generation = this.generation;
    const vault = this.host.renderer.vault;
    const file = vault.getFile(node.file);
    if (!file) {
      this.clearContent();
      this.renderMissing(node);
      return;
    }
    if (file.extension.toLowerCase() !== 'md') {
      this.contentEl.classList.toggle('mod-pdf', file.extension.toLowerCase() === 'pdf');
      // Mit Unterpfad, damit etwa eine PDF-Karte auf ihrer Seite beginnt.
      await this.renderEmbed(this.contentEl, file, node.subpath);
      return;
    }
    const text = await vault.cachedRead(file);
    if (generation !== this.generation) return;
    let shown = text;
    this.firstLine = 0;
    const cache = node.subpath ? this.host.renderer.metadataCache.getFileCache(file) : null;
    const part = cache && node.subpath ? resolveSubpath(cache, node.subpath) : null;
    if (part) {
      shown = text.slice(part.start.offset, part.end?.offset);
      this.firstLine = part.start.line;
    }
    this.preview ??= this.createPreview((line) => {
      void vault
        .process(file, (data) => toggleTaskInText(data, this.firstLine + line))
        .catch((error: unknown) => this.host.report(error));
    });
    await this.preview.set(shown, file.path);
  }

  private previewKey(): string | null {
    const node = this.node;
    if (node.type === 'text') return 'text';
    return node.type === 'file' ? `file:${node.file}\n${node.subpath ?? ''}` : null;
  }

  private createPreview(onToggleTask: (line: number) => void): MarkdownPreview {
    const preview = new MarkdownPreview(this.host.renderer, {
      document: this.contentEl.ownerDocument,
      onToggleTask,
      hoverParent: this.host.hoverParent,
    });
    this.previewOf = this.previewKey();
    this.contentEl.replaceChildren(preview.containerEl);
    return preview;
  }

  /** Bilder, Audio, Video und alles andere so, wie es eine Einbettung in einer Notiz zeigt. */
  private renderEmbed(parentEl: HTMLElement, file: VaultFile, subpath = ''): Promise<void> {
    return this.host.renderer.render(
      `![[${file.path}${subpath}]]`,
      parentEl,
      this.host.sourcePath(),
      {
        addChild: (child) => {
          this.children.push(child);
          child.load();
        },
      },
      { hoverParent: this.host.hoverParent },
    );
  }

  private renderMissing(node: CanvasFileNode): void {
    const document = this.contentEl.ownerDocument;
    const messageEl = document.createElement('div');
    messageEl.className = 'canvas-node-message';
    const textEl = document.createElement('p');
    textEl.textContent = t('common.missing', { name: node.file });
    const choose = this.button(t('canvas.chooseOther'), () => this.host.chooseFile(node.id));
    messageEl.append(textEl, choose);
    if (node.file.toLowerCase().endsWith('.md')) {
      messageEl.append(
        this.button(t('canvas.createNote'), () => this.host.createMissingFile(node.file)),
      );
    }
    this.contentEl.append(messageEl);
  }

  /**
   * Weblinks zeigen Adresse und Knopf statt einer eingebetteten Seite: Der Renderer hat
   * Node-Zugriff, fremde Seiten gehören in den Browser (Bauplan 6.4).
   */
  private renderLink(node: CanvasLinkNode): void {
    const document = this.contentEl.ownerDocument;
    const linkEl = document.createElement('div');
    linkEl.className = 'canvas-link';
    const titleEl = document.createElement('div');
    titleEl.className = 'canvas-link-title';
    titleEl.textContent = hostOf(node.url);
    const urlEl = document.createElement('div');
    urlEl.className = 'canvas-link-url';
    urlEl.textContent = node.url;
    linkEl.append(titleEl, urlEl);
    if (isSafeUrl(node.url)) {
      const open = document.createElement('a');
      open.className = 'external-link canvas-link-open';
      open.href = node.url.trim();
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      open.textContent = t('canvas.openInBrowser');
      linkEl.append(open);
    }
    this.contentEl.append(linkEl);
  }

  private async renderGroup(node: CanvasGroupNode): Promise<void> {
    const file = node.background ? this.host.renderer.vault.getFile(node.background) : null;
    if (!file) return;
    const backgroundEl = this.contentEl.ownerDocument.createElement('div');
    backgroundEl.className = 'canvas-group-background';
    backgroundEl.dataset['backgroundStyle'] = node.backgroundStyle ?? 'cover';
    this.contentEl.append(backgroundEl);
    await this.renderEmbed(backgroundEl, file);
  }

  private button(label: string, run: () => void): HTMLButtonElement {
    const button = this.contentEl.ownerDocument.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', run);
    return button;
  }

  /**
   * Interne Links öffnen in einem neuen Tab, damit das Canvas stehen bleibt; ohne Verlauf käme
   * man sonst schlecht zurück.
   */
  private onContentClick(event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const link = (event.target as Element | null)?.closest?.<HTMLElement>('a.internal-link');
    if (!link) return;
    event.preventDefault();
    event.stopPropagation();
    const linktext = link.dataset['href'] ?? link.getAttribute('href') ?? '';
    const own = this.node.type === 'file' ? this.node.file : this.host.sourcePath();
    const target = parseLinktext(linktext).path === '' ? `${own}${linktext}` : linktext;
    this.host.openLink(target, own, event);
  }

  private clearContent(): void {
    this.preview?.dispose();
    this.preview = null;
    this.previewOf = null;
    for (const child of this.children.splice(0).reverse()) {
      try {
        child.unload();
      } catch (error) {
        this.host.report(error);
      }
    }
    this.contentEl.classList.remove('mod-pdf');
    this.contentEl.replaceChildren();
  }
}

/** Welche Tabart ein Klick wünscht; ohne Zusatztaste ein neuer Tab. */
export function canvasOpenMode(event: MouseEvent | KeyboardEvent): LeafMode {
  const mode = Keymap.isModEvent(event);
  return typeof mode === 'string' ? mode : 'tab';
}

function hostOf(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}
