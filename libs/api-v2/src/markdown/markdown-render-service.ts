import {
  parseLinktext,
  resolveSubpath,
  type LeafMode,
  type MetadataCache,
  type Vault,
  type VaultFile,
} from '@mycel/core';
import { t } from '@mycel/i18n';
import { MarkdownDocument } from '@mycel/markdown';
import type { ExternalLibraries } from '../libraries/external-libraries';
import { watchInternalLinkHover, type HoverLinks, type HoverParent } from '../hover/hover-links';
import type { IconRegistry } from '../icons/icon-registry';
import { AUDIO_TYPES, IMAGE_TYPES, VIDEO_TYPES } from './media-types';
import type { PostProcessorRegistry, RenderChild, SectionInfo } from './post-processors';

/** Öffnet einen Link aus der Leseansicht; `mode` wie bei `Workspace.getLeaf`. */
export type LinkOpener = (linktext: string, sourcePath: string, mode: LeafMode) => unknown;

/** Füllt eine Einbettung `![[Datei]]` einer angemeldeten Endung. */
export type FileEmbed = (
  embed: HTMLElement,
  file: VaultFile,
  subpath: string,
  context: SectionContext,
) => Promise<void> | void;

/** Reagiert auf einen Klick auf einen Tag wie `#projekt` in gerendertem Markdown. */
export type TagOpener = (tag: string, event: MouseEvent) => unknown;

/** URL, unter der ein `<img>` oder `<video>` eine Datei des Vaults lädt. */
export interface ResourceUrl {
  readonly url: string;
  /** Gibt die URL frei, wenn das Element verschwindet; etwa für Blob-URLs. */
  readonly release?: () => void;
}

export interface MarkdownRenderServiceOptions {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  readonly postProcessors: PostProcessorRegistry;
  readonly icons?: IconRegistry;
  /** Für Formeln, Diagramme und Syntaxfarben; ohne sie bleibt der Quelltext stehen. */
  readonly libraries?: ExternalLibraries;
  /** Kanal der Seitenvorschau; ohne ihn melden Links beim Hovern nichts. */
  readonly hoverLinks?: HoverLinks;
  /** Standard, auch wenn die Antwort `null` ist: eine Blob-URL aus dem Dateiinhalt. */
  readonly resourceUrl?: (file: VaultFile) => Promise<ResourceUrl | null>;
  /** Fehler aus Post-Processorn und Einbettungen; Standard ist `console.error`. */
  readonly onError?: (error: unknown) => void;
}

/** Wo Kinder eines gerenderten Abschnitts hinkommen; sie werden mit ihm entladen. */
export interface RenderOwner {
  addChild(child: RenderChild): void;
}

export interface RenderOptions {
  /** Wem das Popover der Hover-Vorschau gehört; Standard: ein eigenes Elternteil je Aufruf. */
  readonly hoverParent?: HoverParent;
  /**
   * Die Blöcke direkt in das Element setzen, ohne eine Hülle je Abschnitt. So beschreiben Plugins
   * das Ergebnis von `MarkdownRenderer.render`: Sie ziehen etwa den ersten Absatz mit
   * `insertBefore` aus dem Element (Tasks).
   */
  readonly flat?: boolean;
  /**
   * Wo der gerenderte Text in seiner Notiz steht, für `getSectionInfo`: Plugins schreiben an die
   * Zeilen, die sie dort bekommen. Ohne Angabe zählt der Text selbst als ganze Notiz; `null`, wenn
   * die Stelle gerade nicht bekannt ist.
   */
  readonly origin?: () => { readonly text: string; readonly line: number } | null;
}

/** Alles, was ein Abschnitt beim Fertigmachen über seine Umgebung wissen muss. */
export interface SectionContext {
  readonly docId: string;
  readonly sourcePath: string;
  /** Das Element um alle Abschnitte, für `PostProcessorContext.containerEl`. */
  readonly containerEl: HTMLElement;
  readonly owner: RenderOwner;
  /** Zeilen eines Elements in der Notiz, für `getSectionInfo`. */
  readonly sectionInfo: (el: HTMLElement) => SectionInfo | null;
  /** Pfade der Notizen, in die dieser Abschnitt schon eingebettet ist; gegen Endlosschleifen. */
  readonly embedChain?: readonly string[];
}

/** Tiefer verschachtelte Einbettungen zeigen nur noch einen Link, wie gegen Schleifen üblich. */
const MAX_EMBED_DEPTH = 5;

/**
 * Icons der Callout-Typen. Themes setzen `--callout-icon` je Typ; das hat Vorrang. Die Namen sind
 * die des eigenen Icon-Sets (Bauplan 8.1).
 */
const CALLOUT_ICONS: Readonly<Record<string, string>> = {
  note: 'pencil',
  abstract: 'list',
  summary: 'list',
  tldr: 'list',
  info: 'info',
  todo: 'circle-check',
  tip: 'info',
  hint: 'info',
  important: 'info',
  success: 'check',
  check: 'check',
  done: 'check',
  question: 'circle-help',
  help: 'circle-help',
  faq: 'circle-help',
  warning: 'triangle-alert',
  caution: 'triangle-alert',
  attention: 'triangle-alert',
  failure: 'x',
  fail: 'x',
  missing: 'x',
  danger: 'circle-x',
  error: 'circle-x',
  bug: 'circle-x',
  example: 'list',
  quote: 'type',
  cite: 'type',
};

/** Quelle der Hover-Links aus gerendertem Markdown, wie in der Plugin-API üblich. */
export const PREVIEW_HOVER_SOURCE = 'preview';

let docCounter = 0;

/** Zufällige ID je Darstellung, für Fußnoten und `MarkdownPostProcessorContext.docId`. */
export function createDocId(): string {
  docCounter = (docCounter + 1) % 0x100000;
  return `${Math.random().toString(36).slice(2, 8)}${docCounter.toString(36)}`;
}

function embedsIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('.internal-embed')];
}

/**
 * Macht gerenderte Abschnitte fertig (Bauplan 5, P2: Leseansicht, Wiki-Links, Einbettungen):
 * markiert Links ohne Ziel, füllt Einbettungen, setzt Callout-Icons und Kopierknöpfe und lässt
 * die Post-Processor-Kette laufen. Die Leseansicht der `MarkdownView` und
 * `MarkdownRenderer.render` der Kompatibilitätsschicht nutzen denselben Dienst.
 */
export class MarkdownRenderService {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  readonly postProcessors: PostProcessorRegistry;
  /** Wird gesetzt, sobald es einen Workspace gibt; ohne ihn bleiben Klicks auf Links wirkungslos. */
  linkOpener: LinkOpener | null = null;
  /** Wird von der Tag-Übersicht gesetzt; ohne sie bleiben Klicks auf Tags wirkungslos. */
  tagOpener: TagOpener | null = null;
  readonly icons: IconRegistry | undefined;
  readonly hoverLinks: HoverLinks | null;
  readonly libraries: ExternalLibraries | null;
  private readonly resourceUrl: (file: VaultFile) => Promise<ResourceUrl | null>;
  private readonly onError: (error: unknown) => void;
  /** Einbettungen eigener Funktionen je Endung, etwa `.base`. */
  private readonly fileEmbeds = new Map<string, FileEmbed>();

  constructor(options: MarkdownRenderServiceOptions) {
    this.vault = options.vault;
    this.metadataCache = options.metadataCache;
    this.postProcessors = options.postProcessors;
    this.icons = options.icons;
    this.hoverLinks = options.hoverLinks ?? null;
    this.libraries = options.libraries ?? null;
    this.resourceUrl = options.resourceUrl ?? (async () => null);
    this.onError =
      options.onError ?? ((error) => console.error('Fehler in der Leseansicht:', error));
  }

  /**
   * Rendert Markdown einmalig in `el` (`MarkdownRenderer.render`). Kinder hängen an `owner` und
   * werden mit ihm entladen; ebenso die Handler für Klicks und für Hover-Links.
   */
  async render(
    markdown: string,
    el: HTMLElement,
    sourcePath: string,
    owner: RenderOwner,
    options: RenderOptions = {},
  ): Promise<void> {
    const { flat = false, hoverParent = { hoverPopover: null } } = options;
    const origin = options.origin ?? (() => ({ text: markdown, line: 0 }));
    const doc = MarkdownDocument.parse(markdown);
    const docId = createDocId();
    const sections = doc.sections.map((section) => {
      const sectionEl = doc.render(section, { document: el.ownerDocument, docId });
      el.append(sectionEl);
      return { section, el: sectionEl };
    });
    const listener = (event: MouseEvent) => this.handleClick(event, sourcePath);
    el.addEventListener('click', listener);
    const stopHover = this.watchLinkHover(el, () => sourcePath, hoverParent);
    owner.addChild({
      load() {},
      unload: () => {
        el.removeEventListener('click', listener);
        stopHover();
      },
    });
    // Die Blöcke je Abschnitt, falls die Hüllen am Ende wegfallen.
    const blocks = new Map<HTMLElement, Node[]>();
    const sectionInfo = (target: HTMLElement): SectionInfo | null => {
      const entry = sections.find((item) =>
        (blocks.get(item.el) ?? [item.el]).some((node) => node.contains(target)),
      );
      const start = entry ? origin() : null;
      if (!entry || !start) return null;
      return {
        text: start.text,
        lineStart: start.line + entry.section.lineStart,
        lineEnd: start.line + entry.section.lineEnd,
      };
    };
    for (const entry of sections) {
      await this.processSection(entry.el, {
        docId,
        sourcePath,
        containerEl: el,
        owner,
        sectionInfo,
      });
      if (flat) {
        const nodes = [...entry.el.childNodes];
        blocks.set(entry.el, nodes);
        entry.el.replaceWith(...nodes);
      }
    }
  }

  /** Meldet an, wie `![[Datei.<endung>]]` aussieht. @returns meldet wieder ab. */
  registerFileEmbed(extension: string, embed: FileEmbed): () => void {
    const key = extension.toLowerCase();
    this.fileEmbeds.set(key, embed);
    return () => {
      if (this.fileEmbeds.get(key) === embed) this.fileEmbeds.delete(key);
    };
  }

  /**
   * Fertigmachen eines Abschnitts: Links, Einbettungen, Callouts, Formeln, dann die
   * Post-Processor. Was sie an Codeblöcken übrig lassen, wird zum Diagramm oder bekommt Farben.
   */
  async processSection(el: HTMLElement, context: SectionContext): Promise<void> {
    this.refreshLinks(el, context.sourcePath);
    this.decorateCallouts(el);
    await this.renderMathIn(el);
    for (const embed of embedsIn(el)) await this.fillEmbed(embed, context).catch(this.onError);
    const frontmatter = this.metadataCache.getCache(context.sourcePath)?.frontmatter;
    for (const processor of this.postProcessors.list()) {
      try {
        await processor(el, {
          docId: context.docId,
          sourcePath: context.sourcePath,
          frontmatter,
          containerEl: context.containerEl,
          addChild: (child) => context.owner.addChild(child),
          getSectionInfo: (target) => context.sectionInfo(target),
        });
      } catch (error) {
        this.onError(error);
      }
    }
    // Erst jetzt: Ein Plugin, das `mermaid` oder eine andere Sprache selbst rendert, hat Vorrang.
    await this.renderDiagrams(el);
    this.addCopyButtons(el);
    await this.libraries?.highlightCodeBlocks(el);
  }

  /** Nur Formeln und Einbettungen, ohne Post-Processor, etwa für eine Tabellenzelle im Editor. */
  async fillInline(el: HTMLElement, sourcePath: string, owner: RenderOwner): Promise<void> {
    await this.renderMathIn(el);
    const context = {
      docId: createDocId(),
      sourcePath,
      containerEl: el,
      owner,
      sectionInfo: () => null,
    };
    for (const embed of embedsIn(el)) await this.fillEmbed(embed, context).catch(this.onError);
  }

  private async renderMathIn(root: HTMLElement): Promise<void> {
    const libraries = this.libraries;
    if (!libraries) return;
    // Nur eigene, noch leere Formeln: Eingebettete Notizen setzen ihre selbst.
    const pending = [...root.querySelectorAll<HTMLElement>('.math:not(.is-loaded)')].map((el) =>
      libraries.fillMath(el, el.textContent ?? '', el.classList.contains('math-block')),
    );
    await Promise.all(pending);
  }

  private async renderDiagrams(root: HTMLElement): Promise<void> {
    const libraries = this.libraries;
    if (!libraries) return;
    for (const code of root.querySelectorAll('pre:not(.frontmatter) > code.language-mermaid')) {
      const container = root.ownerDocument.createElement('div');
      code.parentElement?.replaceWith(container);
      await libraries.renderDiagram(container, (code.textContent ?? '').replace(/\n$/, ''));
    }
  }

  /**
   * Meldet Hover über internen Links in `el` als `hover-link` der Quelle `preview` (Bauplan 5,
   * P2: Seitenvorschau). Liefert eine Funktion zum Abmelden.
   */
  watchLinkHover(
    el: HTMLElement,
    sourcePath: () => string,
    hoverParent: HoverParent,
    source = PREVIEW_HOVER_SOURCE,
  ): () => void {
    return watchInternalLinkHover(el, (event, targetEl, linktext) => {
      this.hoverLinks?.trigger({
        event,
        source,
        hoverParent,
        targetEl,
        linktext,
        sourcePath: sourcePath(),
      });
    });
  }

  /** Setzt `is-unresolved` an internen Links, deren Ziel es nicht gibt; nach jedem Index-Lauf. */
  refreshLinks(root: HTMLElement, sourcePath: string): void {
    for (const link of root.querySelectorAll<HTMLElement>('a.internal-link')) {
      const linktext = link.dataset['href'] ?? link.getAttribute('href') ?? '';
      link.classList.toggle('is-unresolved', !this.resolves(linktext, sourcePath));
    }
  }

  /** Ob ein Link auf eine vorhandene Datei zeigt; Links in dieselbe Notiz zählen immer. */
  resolves(linktext: string, sourcePath: string): boolean {
    const { path } = parseLinktext(linktext);
    return path === '' || this.metadataCache.getFirstLinkpathDest(path, sourcePath) !== null;
  }

  /** Öffnet einen internen Link; Fehler landen dort, wo auch die der Leseansicht landen. */
  openLink(linktext: string, sourcePath: string, mode: LeafMode = false): void {
    if (!this.linkOpener) return;
    void Promise.resolve(this.linkOpener(linktext, sourcePath, mode)).catch(this.onError);
  }

  /**
   * Klicks in gerendertem Markdown: interne Links öffnen (mit Strg oder Mittelklick im neuen Tab),
   * Callouts auf- und zuklappen, Code kopieren, zu Fußnoten springen.
   * @returns ob der Klick behandelt wurde.
   */
  handleClick(event: MouseEvent, sourcePath: string): boolean {
    const target = event.target as Element | null;
    if (!target?.closest) return false;
    const internal = target.closest<HTMLElement>('a.internal-link');
    if (internal) {
      event.preventDefault();
      const linktext = internal.dataset['href'] ?? internal.getAttribute('href') ?? '';
      const mode: LeafMode = event.ctrlKey || event.metaKey || event.button === 1 ? 'tab' : false;
      this.openLink(linktext, sourcePath, mode);
      return true;
    }
    const footnote = target.closest<HTMLAnchorElement>('a.footnote-link');
    if (footnote) {
      event.preventDefault();
      const id = footnote.getAttribute('href')?.slice(1) ?? '';
      footnote.ownerDocument.getElementById(id)?.scrollIntoView({ block: 'center' });
      return true;
    }
    const tag = target.closest<HTMLElement>('a.tag');
    if (tag) {
      event.preventDefault();
      const name = tag.getAttribute('href') ?? tag.textContent ?? '';
      if (this.tagOpener && name !== '') {
        void Promise.resolve(this.tagOpener(name, event)).catch(this.onError);
      }
      return true;
    }
    const copy = target.closest<HTMLElement>('.copy-code-button');
    if (copy) {
      const code = copy.parentElement?.querySelector('code')?.textContent ?? '';
      void copy.ownerDocument.defaultView?.navigator.clipboard
        ?.writeText(code.replace(/\n$/, ''))
        .catch(this.onError);
      return true;
    }
    const title = target.closest<HTMLElement>('.callout.is-collapsible > .callout-title');
    if (title) {
      const callout = title.parentElement;
      const collapsed = callout?.classList.toggle('is-collapsed') ?? false;
      title.querySelector('.callout-fold')?.classList.toggle('is-collapsed', collapsed);
      return true;
    }
    return false;
  }

  private decorateCallouts(root: HTMLElement): void {
    for (const callout of root.querySelectorAll<HTMLElement>('.callout')) {
      const type = callout.dataset['callout'] ?? 'note';
      const iconEl = callout.querySelector(':scope > .callout-title > .callout-icon');
      if (iconEl && !iconEl.firstChild) {
        const name = this.themeCalloutIcon(callout) ?? CALLOUT_ICONS[type] ?? 'pencil';
        this.appendIcon(iconEl, name);
      }
      const foldEl = callout.querySelector(':scope > .callout-title > .callout-fold');
      if (foldEl && !foldEl.firstChild) this.appendIcon(foldEl, 'chevron-down');
    }
  }

  /** `--callout-icon` aus dem Theme, etwa `lucide-flame`; ohne Präfix wie die eigenen Namen. */
  private themeCalloutIcon(callout: HTMLElement): string | null {
    const view = callout.ownerDocument.defaultView;
    if (!view || !callout.isConnected) return null;
    const value = view.getComputedStyle(callout).getPropertyValue('--callout-icon').trim();
    return value ? value.replace(/^lucide-/, '') : null;
  }

  private appendIcon(el: Element, name: string): void {
    const svg = this.icons?.createElement(el.ownerDocument, name);
    if (svg) el.append(svg);
  }

  private addCopyButtons(root: HTMLElement): void {
    for (const pre of root.querySelectorAll<HTMLElement>('pre:not(.frontmatter)')) {
      if (pre.querySelector(':scope > .copy-code-button')) continue;
      const button = pre.ownerDocument.createElement('button');
      button.className = 'copy-code-button';
      button.type = 'button';
      button.textContent = t('menu.copy');
      pre.append(button);
    }
  }

  private async fillEmbed(embed: HTMLElement, context: SectionContext): Promise<void> {
    const src = embed.getAttribute('src') ?? '';
    const { path, subpath } = parseLinktext(src);
    const file =
      path === ''
        ? this.vault.getFile(context.sourcePath)
        : this.metadataCache.getFirstLinkpathDest(path, context.sourcePath);
    if (!file) {
      embed.classList.add('file-embed', 'mod-empty');
      this.embedTitle(embed, t('rendering.notCreated', { path }));
      return;
    }
    const extension = file.extension.toLowerCase();
    if (extension === 'md') return this.fillMarkdownEmbed(embed, file, subpath, context);
    const custom = this.fileEmbeds.get(extension);
    if (custom) return custom(embed, file, subpath, context);
    if (extension === 'pdf' && this.libraries) {
      return this.fillPdfEmbed(embed, file, subpath, context);
    }
    const media = IMAGE_TYPES[extension] ? 'img' : AUDIO_TYPES[extension] ? 'audio' : null;
    const type = media ?? (VIDEO_TYPES[extension] ? 'video' : null);
    if (!type) {
      // Andere Dateien zeigen nur ihren Namen.
      embed.classList.add('file-embed', 'is-loaded');
      this.embedTitle(embed, file.name);
      return;
    }
    const resource = (await this.resourceUrl(file)) ?? (await this.blobUrl(file));
    if (resource.release) context.owner.addChild({ load() {}, unload: resource.release });
    const mediaEl = embed.ownerDocument.createElement(type);
    mediaEl.setAttribute('src', resource.url);
    if (type === 'img') {
      embed.classList.add('image-embed', 'media-embed', 'is-loaded');
      const alt = embed.getAttribute('alt');
      if (alt && alt !== src) mediaEl.setAttribute('alt', alt);
      for (const name of ['width', 'height']) {
        const value = embed.getAttribute(name);
        if (value) mediaEl.setAttribute(name, value);
      }
    } else {
      embed.classList.add(`${type}-embed`, 'media-embed', 'is-loaded');
      mediaEl.setAttribute('controls', '');
    }
    embed.replaceChildren(mediaEl);
  }

  /** Der Viewer samt PDF.js kommt erst mit der ersten PDF-Einbettung. */
  private async fillPdfEmbed(
    embed: HTMLElement,
    file: VaultFile,
    subpath: string,
    context: SectionContext,
  ): Promise<void> {
    const { createPdfEmbed } = await import('../pdf/pdf-embed');
    context.owner.addChild(
      createPdfEmbed(embed, {
        renderer: this,
        libraries: this.libraries!,
        file,
        subpath,
        sourcePath: context.sourcePath,
        onError: this.onError,
      }),
    );
  }

  private async fillMarkdownEmbed(
    embed: HTMLElement,
    file: VaultFile,
    subpath: string,
    context: SectionContext,
  ): Promise<void> {
    const chain = context.embedChain ?? [context.sourcePath];
    embed.classList.add('markdown-embed', 'inline-embed', 'is-loaded');
    if (chain.length > MAX_EMBED_DEPTH || (chain.includes(file.path) && subpath === '')) {
      embed.classList.add('mod-empty');
      this.embedTitle(embed, t('rendering.alreadyEmbedded', { name: file.basename }));
      return;
    }
    const text = await this.readExcerpt(file, subpath);
    const document = embed.ownerDocument;
    const content = document.createElement('div');
    content.className = 'markdown-embed-content';
    const preview = document.createElement('div');
    preview.className = 'markdown-preview-view markdown-rendered';
    const sizer = document.createElement('div');
    sizer.className = 'markdown-preview-sizer markdown-preview-section';
    preview.append(sizer);
    content.append(preview);
    embed.replaceChildren(content);
    if (text === null) {
      embed.classList.add('mod-empty');
      this.embedTitle(
        embed,
        t('rendering.sectionMissing', { section: subpath.slice(1), name: file.basename }),
      );
      return;
    }

    const doc = MarkdownDocument.parse(text);
    const docId = createDocId();
    const rendered = doc.sections.map((section) => {
      const el = doc.render(section, { document, docId });
      sizer.append(el);
      return el;
    });
    const nested: SectionContext = {
      docId,
      sourcePath: file.path,
      containerEl: preview,
      owner: context.owner,
      // Zeilen beziehen sich auf den Ausschnitt, nicht auf die eingebettete Notiz.
      sectionInfo: () => null,
      embedChain: [...chain, file.path],
    };
    for (const el of rendered) await this.processSection(el, nested);
  }

  /**
   * Liest den Teil einer Notiz, auf den ein Unterpfad (`#Abschnitt`, `#^block`) zeigt, für
   * Einbettungen und die Seitenvorschau; ohne Unterpfad alles außer der Frontmatter. `null`, wenn
   * es den Abschnitt nicht gibt.
   */
  async readExcerpt(file: VaultFile, subpath: string): Promise<string | null> {
    return this.excerpt(await this.vault.cachedRead(file), file, subpath);
  }

  private excerpt(text: string, file: VaultFile, subpath: string): string | null {
    const cache = this.metadataCache.getFileCache(file);
    if (subpath === '') {
      const end = cache?.frontmatterPosition?.end.offset;
      return end === undefined ? text : text.slice(end).replace(/^\s*\n/, '');
    }
    const result = cache ? resolveSubpath(cache, subpath) : null;
    if (!result) return null;
    return text.slice(result.start.offset, result.end ? result.end.offset : undefined);
  }

  private embedTitle(embed: HTMLElement, text: string): void {
    const title = embed.ownerDocument.createElement('div');
    title.className = 'file-embed-title';
    title.textContent = text;
    embed.replaceChildren(title);
  }

  private async blobUrl(file: VaultFile): Promise<ResourceUrl> {
    const data = await this.vault.readBinary(file);
    const extension = file.extension.toLowerCase();
    const type = IMAGE_TYPES[extension] ?? AUDIO_TYPES[extension] ?? VIDEO_TYPES[extension] ?? '';
    const url = URL.createObjectURL(new Blob([data], { type }));
    return { url, release: () => URL.revokeObjectURL(url) };
  }
}
