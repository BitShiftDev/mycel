import {
  ApplicationRef,
  type ComponentRef,
  createComponent,
  DOCUMENT,
  effect,
  EnvironmentInjector,
  inject,
  Service,
  untracked,
} from '@angular/core';
import type { SplitSnapshot, TabsSnapshot, WindowSnapshot } from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';
import { SplitPane } from './split-pane';

/** Präfix des Fensternamens; der Main-Prozess lässt nur solche Fenster zu. */
export const POPOUT_NAME_PREFIX = 'mycel-popout-';
const BOUNDS_DELAY_MS = 300;

interface OpenPopout {
  readonly window: Window;
  readonly component: ComponentRef<SplitPane>;
  /** Gesetzt, wenn die App das Fenster schließt; dann bleibt das Layout, wie es ist. */
  closing: boolean;
  readonly dispose: () => void;
}

/** Titel des sichtbaren Tabs der ersten Gruppe, die den aktiven Tab enthält, sonst der ersten. */
export function popoutTitle(root: SplitSnapshot): string {
  const groups: TabsSnapshot[] = [];
  const collect = (node: SplitSnapshot | TabsSnapshot) =>
    node.kind === 'tabs' ? groups.push(node) : node.children.forEach(collect);
  collect(root);
  const group = groups.find((item) => item.leaves.some((leaf) => leaf.active)) ?? groups[0];
  const title = group?.leaves.find((leaf) => leaf.id === group.current)?.title;
  return title ? `${title} – Mycel` : 'Mycel';
}

/** Fenstermerkmale für `window.open`: Innengröße und, falls bekannt, Lage. */
export function popoutFeatures(bounds: WindowSnapshot['bounds']): string {
  const features = [
    'popup',
    `width=${Math.round(bounds.width)}`,
    `height=${Math.round(bounds.height)}`,
  ];
  if (bounds.x !== undefined && bounds.y !== undefined) {
    features.push(`left=${Math.round(bounds.x)}`, `top=${Math.round(bounds.y)}`);
  }
  return features.join(',');
}

/**
 * Popout-Fenster (Bauplan 5, P1): öffnet zu jedem eigenen Fenster im Layout ein Browserfenster
 * und zeichnet darin dieselbe Shell wie im Hauptbereich.
 *
 * Die Fenster laufen im JavaScript-Kontext des Hauptfensters, so wie Plugins es über
 * `activeWindow`/`activeDocument` erwarten: Views, Plugins und Angular-Komponenten bleiben
 * dieselben Objekte, nur ihr DOM hängt in einem anderen Dokument. Stylesheets und die Klassen von
 * `<html>` und `<body>` (Theme hell/dunkel) werden gespiegelt, auch wenn sie sich später ändern,
 * etwa durch Plugin-Styles.
 */
@Service()
export class PopoutWindows {
  private readonly session = inject(VaultSession);
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly document = inject(DOCUMENT);

  private readonly popouts = new Map<string, OpenPopout>();
  /** Das Hauptfenster wird entladen; Popouts gehen mit, das Layout behält sie. */
  private unloading = false;

  constructor() {
    effect(() => {
      const windows = this.session.layout()?.windows ?? [];
      untracked(() => this.sync(windows));
    });
    this.document.defaultView?.addEventListener('pagehide', () => {
      this.unloading = true;
      for (const id of [...this.popouts.keys()]) this.close(id);
    });
  }

  /** Offene Popout-Fenster, etwa für Tests. */
  get openWindows(): ReadonlyMap<string, Window> {
    return new Map([...this.popouts].map(([id, popout]) => [id, popout.window]));
  }

  private sync(windows: readonly WindowSnapshot[]): void {
    const wanted = new Set(windows.map((window) => window.id));
    for (const id of [...this.popouts.keys()]) {
      if (!wanted.has(id)) this.close(id);
    }
    for (const snapshot of windows) {
      const popout = this.popouts.get(snapshot.id) ?? this.open(snapshot);
      if (!popout) continue;
      popout.component.setInput('split', snapshot.root);
      popout.window.document.title = popoutTitle(snapshot.root);
    }
  }

  private open(snapshot: WindowSnapshot): OpenPopout | null {
    const view = this.document.defaultView;
    // Leere URL statt about:blank: kein Navigieren, das Dokument steht sofort bereit.
    const window = view?.open(
      '',
      `${POPOUT_NAME_PREFIX}${snapshot.id}`,
      popoutFeatures(snapshot.bounds),
    );
    if (!window) {
      this.session.error.set(
        'Das Fenster konnte nicht geöffnet werden; die Tabs wurden geschlossen.',
      );
      this.session.workspace()?.closeWindow(snapshot.id);
      return null;
    }
    const document = window.document;
    // Zuerst: Plugins brauchen ihre globalen Helfer, bevor hier etwas gezeichnet wird.
    const attached = this.session.workbench()?.popouts.attach(snapshot.id, window);
    const stopMirroring = this.mirrorDocument(document);
    // Kürzel der Befehle gelten auch hier (Bauplan 5, P2); Dialoge öffnen im Hauptfenster.
    const keys = this.session.workbench()?.keymap.attach(document);
    const tips = this.session.workbench()?.tooltips.attach(document);
    const zoom = this.session.workbench()?.imageZoom.attach(document);
    const hostEl = this.createShell(document);
    const component = createComponent(SplitPane, {
      environmentInjector: this.injector,
      hostElement: hostEl,
    });
    // Erst nach dem Erzeugen: Angular setzt beim Anlegen die Host-Klassen der Komponente.
    hostEl.classList.add('mod-root');
    component.setInput('split', snapshot.root);
    this.appRef.attachView(component.hostView);

    let boundsTimer: ReturnType<typeof setTimeout> | null = null;
    const saveBounds = () => {
      if (boundsTimer !== null) clearTimeout(boundsTimer);
      boundsTimer = setTimeout(() => {
        boundsTimer = null;
        if (popout.closing || window.closed) return;
        this.session.workspace()?.setWindowBounds(snapshot.id, {
          x: window.screenX,
          y: window.screenY,
          width: window.innerWidth,
          height: window.innerHeight,
        });
      }, BOUNDS_DELAY_MS);
    };
    const onClosed = () => {
      if (popout.closing || this.unloading) return;
      // Der Nutzer hat das Fenster geschlossen: seine Tabs schließen mit (Bauplan 5, P1).
      popout.closing = true;
      this.destroy(snapshot.id);
      this.session.workspace()?.closeWindow(snapshot.id);
    };
    window.addEventListener('resize', saveBounds);
    window.addEventListener('blur', saveBounds);
    window.addEventListener('pagehide', onClosed);

    const popout: OpenPopout = {
      window,
      component,
      closing: false,
      dispose: () => {
        if (boundsTimer !== null) clearTimeout(boundsTimer);
        attached?.dispose();
        stopMirroring();
        keys?.dispose();
        tips?.dispose();
        zoom?.dispose();
        window.removeEventListener('resize', saveBounds);
        window.removeEventListener('blur', saveBounds);
        window.removeEventListener('pagehide', onClosed);
      },
    };
    this.popouts.set(snapshot.id, popout);
    return popout;
  }

  /** Grundgerüst wie im Hauptfenster, damit dieselben Strukturklassen und Styles greifen. */
  private createShell(document: Document): HTMLElement {
    const appEl = document.createElement('div');
    appEl.className = 'app-container mycel-popout';
    const mainEl = document.createElement('div');
    mainEl.className = 'horizontal-main-container';
    const workspaceEl = document.createElement('div');
    workspaceEl.className = 'workspace';
    const hostEl = document.createElement('div');
    workspaceEl.append(hostEl);
    mainEl.append(workspaceEl);
    appEl.append(mainEl);
    document.body.replaceChildren(appEl);
    return hostEl;
  }

  /** Spiegelt Stylesheets, Sprache und Klassen des Hauptfensters; liefert das Abmelden zurück. */
  private mirrorDocument(target: Document): () => void {
    const source = this.document;
    target.documentElement.lang = source.documentElement.lang;
    const copies = new Map<Node, Node>();
    const copy = (node: Node) => {
      if (!(node instanceof HTMLStyleElement || node instanceof HTMLLinkElement)) return;
      if (node instanceof HTMLLinkElement && node.rel !== 'stylesheet') return;
      const clone = node.cloneNode(true);
      // Absolute Adresse, damit das leere Dokument die Datei sicher findet.
      if (clone instanceof HTMLLinkElement && node instanceof HTMLLinkElement)
        clone.href = node.href;
      copies.set(node, clone);
      // An derselben Stelle wie im Hauptfenster: Plugin-Styles stehen dort vor Theme und Snippets.
      let next = node.nextSibling;
      while (next && !copies.has(next)) next = next.nextSibling;
      target.head.insertBefore(clone, next ? (copies.get(next) ?? null) : null);
    };
    const copyAttributes = () => {
      for (const [from, to] of [
        [source.documentElement, target.documentElement],
        [source.body, target.body],
      ] as const) {
        to.className = from.className;
        const style = from.getAttribute('style');
        if (style === null) to.removeAttribute('style');
        else to.setAttribute('style', style);
      }
    };
    source.head.childNodes.forEach(copy);
    copyAttributes();

    const headObserver = new MutationObserver((records) => {
      for (const record of records) {
        if (record.target === source.head) {
          record.addedNodes.forEach(copy);
          record.removedNodes.forEach((node) => {
            (copies.get(node) as ChildNode | undefined)?.remove();
            copies.delete(node);
          });
          continue;
        }
        // Angular und Plugins ändern auch den Inhalt bestehender <style>-Elemente.
        const style =
          record.target instanceof HTMLStyleElement ? record.target : record.target.parentNode;
        const clone = style ? copies.get(style) : undefined;
        if (style && clone) clone.textContent = style.textContent;
      }
    });
    const attributeObserver = new MutationObserver(copyAttributes);
    headObserver.observe(source.head, { characterData: true, childList: true, subtree: true });
    attributeObserver.observe(source.documentElement, { attributeFilter: ['class', 'style'] });
    attributeObserver.observe(source.body, { attributeFilter: ['class', 'style'] });
    return () => {
      headObserver.disconnect();
      attributeObserver.disconnect();
    };
  }

  /** Schließt ein Fenster von der App aus, ohne das Layout zu ändern. */
  private close(id: string): void {
    const popout = this.popouts.get(id);
    if (!popout) return;
    popout.closing = true;
    this.destroy(id);
    if (!popout.window.closed) popout.window.close();
  }

  private destroy(id: string): void {
    const popout = this.popouts.get(id);
    if (!popout) return;
    this.popouts.delete(id);
    popout.dispose();
    this.appRef.detachView(popout.component.hostView);
    popout.component.destroy();
  }
}
