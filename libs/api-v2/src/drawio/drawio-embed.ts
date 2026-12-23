import type { VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import type { MarkdownRenderService, SectionContext } from '../markdown/markdown-render-service';

/**
 * `![[Prozess.drawio]]` als Diagramm in der Notiz; `#Seite-2` wählt eine Seite. Ändert sich die
 * Datei, zeichnet sich die Einbettung neu.
 */
export async function createDrawioEmbed(
  embed: HTMLElement,
  file: VaultFile,
  subpath: string,
  context: SectionContext,
  renderer: MarkdownRenderService,
): Promise<void> {
  const { DrawioViewer } = await import('./drawio-viewer');
  embed.classList.add('drawio-embed', 'is-loaded');
  embed.replaceChildren();
  const viewer = new DrawioViewer({
    parentEl: embed,
    icons: renderer.icons,
    embedded: true,
    page: subpath.replace(/^#/, '') || undefined,
    name: () => file.name,
    open: {
      label: t('menu.openInNewTab'),
      run: () => void renderer.linkOpener?.(file.path, context.sourcePath, 'tab'),
    },
  });
  const { vault } = renderer;
  const read = async () => viewer.setText(await vault.cachedRead(file));
  const stop = vault.on((event) => {
    if (event.type === 'modify' && event.entry === file) void read();
  });
  context.owner.addChild({
    load() {},
    unload() {
      stop();
      viewer.destroy();
    },
  });
  await read();
}
