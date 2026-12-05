import type { VaultFile } from '@mycel/core';
import type { BasesEnvironment } from '@mycel/core/bases';
import type { MarkdownRenderService, SectionContext } from '../markdown/markdown-render-service';
import type { PostProcessorContext, RenderChild } from '../markdown/post-processors';
import type { BaseViewer } from './base-viewer';

export interface BaseEmbedOptions {
  readonly renderer: MarkdownRenderService;
  readonly env: BasesEnvironment;
}

/** Die Oberfläche kommt erst mit der ersten Base in einer Notiz. */
async function embedded(
  parentEl: HTMLElement,
  options: BaseEmbedOptions & { view?: string; thisPath: string },
): Promise<BaseViewer> {
  const { BaseViewer } = await import('./base-viewer');
  return new BaseViewer({
    parentEl,
    renderer: options.renderer,
    env: options.env,
    view: options.view,
    thisFile: () => options.env.vault.getFile(options.thisPath),
  });
}

function child(viewer: BaseViewer, stop: () => void = () => {}): RenderChild {
  return {
    load() {},
    unload() {
      stop();
      void viewer.destroy();
    },
  };
}

/**
 * `![[Bücher.base#Gelesen]]` in Notiz, Canvas-Karte oder Seitenvorschau (Bauplan 5, P5; wie in der
 * öffentlichen Hilfe: ohne `#` die erste Ansicht). `this` ist die einbettende Datei.
 */
export async function createBaseEmbed(
  embed: HTMLElement,
  file: VaultFile,
  subpath: string,
  context: SectionContext,
  options: BaseEmbedOptions,
): Promise<void> {
  embed.classList.add('bases-embed', 'is-loaded');
  embed.replaceChildren();
  const view = subpath.replace(/^#/, '');
  const viewer = await embedded(embed, {
    ...options,
    thisPath: context.sourcePath,
    ...(view ? { view } : {}),
  });
  const read = async () => viewer.setText(await options.env.vault.cachedRead(file));
  const stop = options.env.vault.on((event) => {
    if (event.type === 'modify' && event.entry === file) void read();
  });
  context.owner.addChild(child(viewer, stop));
  await read();
}

/** Ein Codeblock ```` ```base ```` mit dem Quelltext der Base. */
export async function createBaseCodeBlock(
  source: string,
  el: HTMLElement,
  context: PostProcessorContext,
  options: BaseEmbedOptions,
): Promise<void> {
  el.classList.add('bases-embed');
  const viewer = await embedded(el, { ...options, thisPath: context.sourcePath });
  context.addChild(child(viewer));
  viewer.setText(source);
}
