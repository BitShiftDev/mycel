import { deviceKind } from '@mycel/core';
import { t } from '@mycel/i18n';
import {
  EDITOR_HOVER_SOURCE,
  HoverPopover,
  Keymap,
  parseLinktext,
  PREVIEW_HOVER_SOURCE,
  type HoverLinkEvent,
  type MarkdownRenderService,
  type MetadataCache,
  type RenderChild,
  type Vault,
  type VaultFile,
  type Workbench,
} from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

interface PreviewContext {
  readonly workbench: Workbench;
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
}

/** Datei hinter einem Hover-Link; ohne Pfad die Quelle selbst (`[[#Abschnitt]]`). */
function resolveTarget(context: PreviewContext, event: HoverLinkEvent): VaultFile | null {
  const { path } = parseLinktext(event.linktext);
  const sourcePath = event.sourcePath ?? '';
  if (path === '') return context.vault.getFile(sourcePath);
  return (
    context.metadataCache.getFirstLinkpathDest(path, sourcePath) ?? context.vault.getFile(path)
  );
}

/** Ob die Seitenvorschau auf dieses Ereignis reagiert: Quelle bekannt, Strg/⌘ falls verlangt. */
function wantsPreview(workbench: Workbench, event: HoverLinkEvent): boolean {
  const source = workbench.hoverLinks.getSource(event.source);
  if (source?.defaultMod) return Keymap.isModifier(event.event, 'Mod');
  return true;
}

/**
 * Füllt das Popover: Notizen gerendert wie eine Einbettung (`.markdown-embed`), andere Dateien
 * über `![[…]]`, damit Bilder und Medien wie in der Leseansicht erscheinen.
 */
async function fillPopover(
  renderer: MarkdownRenderService,
  popover: HoverPopover,
  file: VaultFile,
  subpath: string,
): Promise<void> {
  const document = popover.hoverEl.ownerDocument;
  const children: RenderChild[] = [];
  popover.onHide(() => {
    for (const child of children.splice(0).reverse()) child.unload();
  });
  const owner = { addChild: (child: RenderChild) => (children.push(child), child.load()) };

  const embedEl = document.createElement('div');
  embedEl.className = 'markdown-embed is-loaded';
  const contentEl = document.createElement('div');
  contentEl.className = 'markdown-embed-content';
  const previewEl = document.createElement('div');
  previewEl.className = 'markdown-preview-view markdown-rendered';
  const sizerEl = document.createElement('div');
  sizerEl.className = 'markdown-preview-sizer markdown-preview-section';
  previewEl.append(sizerEl);
  contentEl.append(previewEl);
  embedEl.append(contentEl);
  popover.hoverEl.append(embedEl);

  const isNote = file.extension.toLowerCase() === 'md';
  // Andere Dateien wie eine Einbettung, samt Unterpfad: `Buch.pdf#page=4` zeigt Seite 4.
  const text = isNote ? await renderer.readExcerpt(file, subpath) : `![[${file.path}${subpath}]]`;
  if (popover.state === 'hidden') return;
  if (text === null) {
    embedEl.classList.add('mod-empty');
    sizerEl.textContent = t('pagePreview.sectionMissing', {
      section: subpath.slice(1),
      note: file.basename,
    });
  } else if (text.trim() === '') {
    embedEl.classList.add('mod-empty');
    sizerEl.textContent = t('pagePreview.empty', { name: file.basename });
  } else {
    // Links in der Vorschau öffnen ihrerseits Vorschauen; das Popover ist deren Elternteil.
    await renderer.render(text, sizerEl, file.path, owner, { hoverParent: popover });
  }
  popover.reposition();
}

/** Zeigt, dass es das Ziel eines Links (noch) nicht gibt. */
function fillMissing(popover: HoverPopover, linktext: string): void {
  const messageEl = popover.hoverEl.ownerDocument.createElement('div');
  messageEl.className = 'markdown-embed mod-empty';
  messageEl.textContent = t('pagePreview.notCreated', { name: parseLinktext(linktext).path });
  popover.hoverEl.append(messageEl);
}

/**
 * Seitenvorschau als internes Plugin (Bauplan 5, P2: `page-preview`): Hört auf Hover-Links aus
 * Leseansicht, Editor, Seitenleisten und Plugins und zeigt die verlinkte Notiz in einem
 * {@link HoverPopover}. Im Editor und in Listen verlangen die Quellen Strg bzw. ⌘, in der
 * Leseansicht nicht; einstellen lässt sich das noch nicht.
 */
export const pagePreviewPlugin: CorePlugin = {
  id: 'page-preview',
  load({ workbench, vault, metadataCache, disposables }) {
    const context: PreviewContext = { workbench, vault, metadataCache };
    disposables.add(
      workbench.hoverLinks.registerSource(PREVIEW_HOVER_SOURCE, {
        display: t('views.readingView'),
        defaultMod: false,
      }),
    );
    disposables.add(
      workbench.hoverLinks.registerSource(EDITOR_HOVER_SOURCE, {
        display: 'Editor',
        defaultMod: true,
      }),
    );
    // Ein Finger schwebt nicht: Nach dem Antippen ginge die Vorschau ungefragt über der Notiz auf.
    if (deviceKind() === 'phone') return;
    disposables.add(
      workbench.hoverLinks.on((event) => {
        const renderer = workbench.markdownRenderer;
        if (!renderer || !wantsPreview(workbench, event)) return;
        const current = event.hoverParent.hoverPopover;
        // Steht schon eine Vorschau für dasselbe Element, bleibt sie.
        if (
          current instanceof HoverPopover &&
          current.state !== 'hidden' &&
          event.targetEl !== null &&
          current.targetEl === event.targetEl
        ) {
          return;
        }
        const popover = new HoverPopover(event.hoverParent, event.targetEl, {
          document: workbench.document,
          staticPos: event.targetEl ? null : { x: event.event.clientX, y: event.event.clientY },
        });
        const file = resolveTarget(context, event);
        if (!file) {
          fillMissing(popover, event.linktext);
          return;
        }
        const { subpath } = parseLinktext(event.linktext);
        fillPopover(renderer, popover, file, subpath).catch((error: unknown) => {
          console.error('Seitenvorschau fehlgeschlagen:', error);
          popover.hide();
        });
      }),
    );
  },
};
