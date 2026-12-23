import { describeError } from '@mycel/core';
import { inject, Service } from '@angular/core';
import {
  createLinkOpener,
  focusEditor,
  Keymap,
  MarkdownView,
  PdfView,
  type HoverParent,
} from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';

export interface RevealOptions {
  readonly follow?: boolean;
  readonly focus?: boolean;
}

/**
 * Öffnen und Vorschau aus den Seitenleisten (Backlinks, ausgehende Links, Tags): dieselben Wege
 * wie Klicks in der Leseansicht, damit sich alle Listen gleich verhalten. Wohin geöffnet wird,
 * entscheidet `Keymap.isModEvent`: Strg bzw. ⌘ oder die mittlere Maustaste öffnet einen neuen Tab.
 */
@Service()
export class LinkNavigation {
  private readonly session = inject(VaultSession);

  /**
   * Öffnet eine Datei des Vaults, mit `subpath` an einer Überschrift (`#Titel`) oder einem Block
   * (`#^id`), bei einem PDF auf einer Seite (`#page=3`). Für Listen, die nicht von der offenen Notiz ausgehen, etwa Suche und Lesezeichen.
   */
  openFile(path: string, event: MouseEvent | KeyboardEvent, subpath?: string): void {
    // Anhänge ohne Ansicht (aus Graph, Suche, Lesezeichen …) öffnet das Standardprogramm.
    const opened = this.session.workspace()?.showFile(path, Keymap.isModEvent(event));
    void opened
      ?.then((leaf) => {
        const view = leaf?.view;
        if (!subpath || !(view instanceof MarkdownView || view instanceof PdfView)) return;
        view.revealSubpath(subpath);
      })
      .catch((error: unknown) => this.report(error));
  }

  /**
   * Öffnet eine Datei, die mit der offenen Notiz verbunden ist (Backlinks, ausgehende Links,
   * lokaler Graph): in der neuen Oberfläche wie ein Link als Spalte daneben.
   */
  followFile(path: string, event: MouseEvent | KeyboardEvent): void {
    const opened = this.session.workspace()?.followFile(path, Keymap.isModEvent(event));
    void opened?.catch((error: unknown) => this.report(error));
  }

  /** Öffnet einen Link wie in der Leseansicht; fehlende Notizen werden angelegt. */
  openLinktext(linktext: string, sourcePath: string, event: MouseEvent | KeyboardEvent): void {
    const workspace = this.session.workspace();
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    if (!workspace || !vault || !metadataCache) return;
    const open = createLinkOpener({ workspace, vault, metadataCache, follow: true });
    void Promise.resolve(open(linktext, sourcePath, Keymap.isModEvent(event))).catch(
      (error: unknown) => this.report(error),
    );
  }

  /**
   * Öffnet eine Notiz und markiert einen Bereich darin, etwa einen Suchtreffer. Mit `follow` wie
   * {@link followFile}, etwa für die Erwähnungen der offenen Notiz. Der Fokus wandert nur mit
   * `focus` in die Notiz: In der Trefferliste einer Seitenleiste will man meist weiterblättern.
   */
  async revealRange(
    path: string,
    from: number,
    to: number,
    event: MouseEvent | KeyboardEvent,
    { follow = false, focus = false }: RevealOptions = {},
  ): Promise<void> {
    try {
      const workspace = this.session.workspace();
      const mode = Keymap.isModEvent(event);
      const leaf = await (follow
        ? workspace?.followFile(path, mode)
        : workspace?.showFile(path, mode));
      if (leaf?.view instanceof MarkdownView) leaf.view.revealRange(from, to);
      if (focus) focusEditor(leaf ?? null);
    } catch (error) {
      this.report(error);
    }
  }

  /** Meldet einen Hover-Link an die Seitenvorschau (Bauplan 5, P2). */
  hover(
    event: MouseEvent,
    source: string,
    hoverParent: HoverParent,
    linktext: string,
    sourcePath = '',
  ): void {
    const targetEl = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    this.session.workbench()?.hoverLinks.trigger({
      event,
      source,
      hoverParent,
      targetEl,
      linktext,
      sourcePath,
    });
  }

  private report(error: unknown): void {
    this.session.error.set(describeError(error));
  }
}
