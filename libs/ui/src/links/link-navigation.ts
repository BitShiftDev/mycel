import { describeError } from '@mycel/core';
import { inject, Service } from '@angular/core';
import { createLinkOpener, Keymap, MarkdownView, type HoverParent } from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';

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
   * (`#^id`).
   */
  openFile(path: string, event: MouseEvent | KeyboardEvent, subpath?: string): void {
    // Anhänge ohne Ansicht (aus Graph, Suche, Lesezeichen …) öffnet das Standardprogramm.
    const opened = this.session.workspace()?.openFileOrSystem(path, Keymap.isModEvent(event));
    void opened
      ?.then((leaf) => {
        if (subpath && leaf?.view instanceof MarkdownView) leaf.view.revealSubpath(subpath);
      })
      .catch((error: unknown) => this.report(error));
  }

  /** Öffnet einen Link wie in der Leseansicht; fehlende Notizen werden angelegt. */
  openLinktext(linktext: string, sourcePath: string, event: MouseEvent | KeyboardEvent): void {
    const workspace = this.session.workspace();
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    if (!workspace || !vault || !metadataCache) return;
    const open = createLinkOpener({ workspace, vault, metadataCache });
    void Promise.resolve(open(linktext, sourcePath, Keymap.isModEvent(event))).catch(
      (error: unknown) => this.report(error),
    );
  }

  /** Öffnet eine Notiz und markiert einen Bereich darin, etwa einen Treffer der Backlinks. */
  async revealRange(path: string, from: number, to: number, event: MouseEvent): Promise<void> {
    try {
      const leaf = await this.session.workspace()?.openFile(path, Keymap.isModEvent(event));
      if (leaf?.view instanceof MarkdownView) leaf.view.revealRange(from, to);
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
